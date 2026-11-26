"""
RAG Document Processor — file filtering, language detection, and chunking.

Responsibilities:
  - Accept a list of IndexableFile objects from the API caller.
  - Filter out files that must NOT be indexed (secrets, binaries, build artefacts).
  - Detect the programming language for each file (used as chunk metadata).
  - Split file content into overlapping chunks using LangChain text splitters.
  - Return a flat list of DocumentChunk objects ready for embedding.

No I/O happens here — this module is purely CPU-bound and therefore fully testable
without any external services or mock objects.
"""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field as dc_field
from typing import Dict, List, Tuple

from langchain_text_splitters import RecursiveCharacterTextSplitter

from app.core.logging import get_logger
from app.schemas.rag import ChunkMetadata, IndexableFile

logger = get_logger(__name__)

# ---------------------------------------------------------------------------
# File-type constants
# ---------------------------------------------------------------------------

#: Extensions the RAG system will index.
ALLOWED_EXTENSIONS: frozenset[str] = frozenset(
    {
        # Documentation
        ".md", ".rst", ".txt",
        # Python
        ".py",
        # JavaScript / TypeScript
        ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs",
        # Container / orchestration
        ".dockerfile",
        # Config / IaC
        ".yaml", ".yml", ".toml", ".json",
        ".tf", ".tfvars",
        # Shell
        ".sh", ".bash",
        # Other languages
        ".go", ".rs", ".java", ".rb",
    }
)

#: Bare filenames (no extension) that are allowed.
ALLOWED_BARE_NAMES: frozenset[str] = frozenset(
    {
        "dockerfile",
        "makefile",
        "jenkinsfile",
        "vagrantfile",
        "procfile",
        "brewfile",
        "caddyfile",
        "gemfile",
        "rakefile",
        "containerfile",
    }
)

#: Path sub-strings that cause a file to be EXCLUDED (checked lower-cased).
BLOCKED_PATH_SEGMENTS: Tuple[str, ...] = (
    "node_modules/",
    "node_modules\\",
    ".git/",
    ".git\\",
    "__pycache__/",
    ".pytest_cache/",
    ".mypy_cache/",
    ".ruff_cache/",
    "dist/",
    "dist\\",
    "build/",
    "build\\",
    ".next/",
    ".next\\",
    "out/",
    "coverage/",
    ".nyc_output/",
    "vendor/",
    ".venv/",
    ".venv\\",
    "venv/",
    "venv\\",
    "site-packages/",
    ".eggs/",
    "target/",          # Rust/Maven build output
    ".gradle/",
)

#: Regex patterns for secret/credential files (matched against bare filename, lower-cased).
_SECRET_PATTERNS: Tuple[str, ...] = (
    r"^\.env$",
    r"^\.env\.",
    r"\.env$",
    r"^secrets?\.(ya?ml|json|toml)$",
    r"^credentials?\.(ya?ml|json|toml)$",
    r"^auth\.(ya?ml|json)$",
    r"\.pem$",
    r"\.p12$",
    r"\.pfx$",
    r"\.key$",
    r"^id_rsa",
    r"^id_ed25519",
    r"^id_ecdsa",
    r"\.htpasswd$",
    r"^kubeconfig$",
    r"service.?account.*\.json$",
)
_SECRET_RE = re.compile("|".join(_SECRET_PATTERNS), re.IGNORECASE)

#: Max raw characters to load per file.
MAX_FILE_CHARS = 120_000

# ---------------------------------------------------------------------------
# Language detection
# ---------------------------------------------------------------------------

_EXT_TO_LANG: Dict[str, str] = {
    ".py": "python",
    ".js": "javascript", ".jsx": "javascript", ".mjs": "javascript", ".cjs": "javascript",
    ".ts": "typescript", ".tsx": "typescript",
    ".yaml": "yaml", ".yml": "yaml",
    ".json": "json",
    ".toml": "toml",
    ".tf": "terraform", ".tfvars": "terraform",
    ".sh": "bash", ".bash": "bash",
    ".md": "markdown",
    ".rst": "rst",
    ".txt": "text",
    ".go": "go",
    ".rs": "rust",
    ".java": "java",
    ".rb": "ruby",
    ".dockerfile": "dockerfile",
}

# LangChain Language enum values (subset that exists in langchain-text-splitters 0.3.x)
_LANG_TO_LC: Dict[str, str] = {
    "python": "python",
    "javascript": "js",
    "typescript": "js",
    "markdown": "markdown",
    "go": "go",
    "rust": "rust",
    "java": "java",
    "ruby": "ruby",
}


def detect_language(path: str) -> str:
    """Return a normalised language label for the given file path."""
    lower = path.lower()
    bare = lower.rsplit("/", 1)[-1].rsplit("\\", 1)[-1]

    if bare in {"dockerfile", "containerfile"} or bare.startswith("dockerfile."):
        return "dockerfile"
    if bare == "makefile" or bare.startswith("makefile."):
        return "makefile"
    if bare == "jenkinsfile":
        return "groovy"

    if "." in bare:
        ext = "." + bare.rsplit(".", 1)[-1]
        return _EXT_TO_LANG.get(ext, "text")
    return "text"


# ---------------------------------------------------------------------------
# File filter
# ---------------------------------------------------------------------------


@dataclass
class FilterResult:
    allowed: List[IndexableFile] = dc_field(default_factory=list)
    skipped: Dict[str, str] = dc_field(default_factory=dict)  # path → reason


def _is_secret(bare: str, full_lower: str) -> bool:
    return bool(_SECRET_RE.search(bare) or _SECRET_RE.search(full_lower))


def _has_blocked_segment(path_lower: str) -> str | None:
    for seg in BLOCKED_PATH_SEGMENTS:
        if seg in path_lower:
            return seg.strip("/\\")
    return None


def filter_files(files: List[IndexableFile]) -> FilterResult:
    """Apply all exclusion rules; return allowed files and a reason map for skipped ones."""
    result = FilterResult()

    for f in files:
        path_lower = f.path.lower()
        bare = path_lower.rsplit("/", 1)[-1].rsplit("\\", 1)[-1]

        # 1. Secret / credential guard
        if _is_secret(bare, path_lower):
            result.skipped[f.path] = "blocked:secret_or_credential"
            continue

        # 2. Blocked path segments
        seg = _has_blocked_segment(path_lower)
        if seg is not None:
            result.skipped[f.path] = f"blocked:excluded_directory ({seg})"
            continue

        # 3. Extension / bare-name allowlist
        if "." in bare:
            ext = "." + bare.rsplit(".", 1)[-1]
            if ext not in ALLOWED_EXTENSIONS:
                result.skipped[f.path] = f"blocked:unsupported_extension ({ext})"
                continue
        else:
            if bare not in ALLOWED_BARE_NAMES:
                result.skipped[f.path] = f"blocked:no_extension_not_allowlisted ({bare})"
                continue

        # 4. Empty content
        if not f.content or not f.content.strip():
            result.skipped[f.path] = "skipped:empty_content"
            continue

        result.allowed.append(f)

    logger.info(
        "rag_filter_complete allowed=%d skipped=%d",
        len(result.allowed),
        len(result.skipped),
    )
    return result


# ---------------------------------------------------------------------------
# Chunking
# ---------------------------------------------------------------------------


@dataclass
class DocumentChunk:
    chunk_id: str
    content: str
    metadata: ChunkMetadata


def _make_chunk_id(project_id: str, file_path: str, chunk_index: int) -> str:
    raw = f"{project_id}::{file_path}::{chunk_index}"
    return hashlib.sha256(raw.encode()).hexdigest()[:32]


def _build_splitter(language: str, char_size: int, char_overlap: int) -> RecursiveCharacterTextSplitter:
    """Create a language-aware splitter, falling back to generic separators."""
    lc_lang = _LANG_TO_LC.get(language)
    if lc_lang:
        try:
            from langchain_text_splitters import Language as LcLanguage
            return RecursiveCharacterTextSplitter.from_language(
                language=LcLanguage(lc_lang),
                chunk_size=char_size,
                chunk_overlap=char_overlap,
            )
        except (ValueError, ImportError):
            pass
    return RecursiveCharacterTextSplitter(
        chunk_size=char_size,
        chunk_overlap=char_overlap,
        separators=["\n\n", "\n", " ", ""],
    )


def chunk_file(
    project_id: str,
    repository: str,
    file: IndexableFile,
    chunk_size: int = 600,
    chunk_overlap: int = 80,
) -> List[DocumentChunk]:
    """
    Split a single file into overlapping text chunks.

    Chunk sizes are expressed in *tokens* by the user but converted to
    characters internally (average English token ≈ 4 chars) to avoid
    requiring tiktoken at index time.
    """
    content = file.content[:MAX_FILE_CHARS]
    language = detect_language(file.path)

    char_size = chunk_size * 4
    char_overlap = chunk_overlap * 4

    splitter = _build_splitter(language, char_size, char_overlap)
    raw_chunks = splitter.split_text(content)
    if not raw_chunks:
        raw_chunks = [content]

    chunks: List[DocumentChunk] = []
    total = len(raw_chunks)
    lines_seen = 0

    for idx, chunk_text in enumerate(raw_chunks):
        chunk_id = _make_chunk_id(project_id, file.path, idx)
        start_line = lines_seen + 1
        lines_in_chunk = chunk_text.count("\n")
        end_line = start_line + lines_in_chunk
        lines_seen = end_line

        metadata = ChunkMetadata(
            project_id=project_id,
            repository=repository,
            file_path=file.path,
            chunk_id=chunk_id,
            commit_hash=file.commit_hash or "",
            language=language,
            start_line=start_line,
            end_line=end_line,
            chunk_index=idx,
            total_chunks_in_file=total,
        )
        chunks.append(DocumentChunk(chunk_id=chunk_id, content=chunk_text, metadata=metadata))

    return chunks


def process_files(
    project_id: str,
    repository: str,
    files: List[IndexableFile],
    chunk_size: int = 600,
    chunk_overlap: int = 80,
) -> Tuple[List[DocumentChunk], Dict[str, str]]:
    """
    Filter then chunk all files for a project.

    Returns:
        (chunks_to_index, skipped_reasons_map)
    """
    filter_result = filter_files(files)
    all_chunks: List[DocumentChunk] = []

    for allowed_file in filter_result.allowed:
        try:
            file_chunks = chunk_file(
                project_id=project_id,
                repository=repository,
                file=allowed_file,
                chunk_size=chunk_size,
                chunk_overlap=chunk_overlap,
            )
            all_chunks.extend(file_chunks)
        except Exception as exc:  # noqa: BLE001
            logger.warning("rag_chunk_failed path=%s error=%s", allowed_file.path, exc)
            filter_result.skipped[allowed_file.path] = f"error:chunking_failed ({exc})"

    logger.info(
        "rag_process_complete total_chunks=%d skipped=%d",
        len(all_chunks),
        len(filter_result.skipped),
    )
    return all_chunks, filter_result.skipped
