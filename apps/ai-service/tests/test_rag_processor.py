"""
Tests for RAG document processor — file filtering, language detection, and chunking.

These tests are purely CPU-bound: no network, no ChromaDB, no LLM.
"""

from __future__ import annotations

import pytest

from app.schemas.rag import IndexableFile
from app.services.rag_document_processor import (
    ALLOWED_BARE_NAMES,
    ALLOWED_EXTENSIONS,
    chunk_file,
    detect_language,
    filter_files,
    process_files,
)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _file(path: str, content: str = "# content\npass\n", commit: str = "") -> IndexableFile:
    # Use model_construct so filter_files() can be tested directly on secret paths
    # (schema-level validation is tested separately in TestIndexableFileValidator).
    return IndexableFile.model_construct(path=path, content=content, commit_hash=commit)


# ---------------------------------------------------------------------------
# detect_language
# ---------------------------------------------------------------------------


class TestDetectLanguage:
    def test_dockerfile_bare(self):
        assert detect_language("Dockerfile") == "dockerfile"

    def test_dockerfile_with_suffix(self):
        assert detect_language("Dockerfile.prod") == "dockerfile"

    def test_python_file(self):
        assert detect_language("src/app.py") == "python"

    def test_typescript_file(self):
        assert detect_language("frontend/src/App.tsx") == "typescript"

    def test_yaml_file(self):
        assert detect_language("k8s/deployment.yaml") == "yaml"

    def test_makefile(self):
        assert detect_language("Makefile") == "makefile"

    def test_jenkinsfile(self):
        assert detect_language("Jenkinsfile") == "groovy"

    def test_shell_script(self):
        assert detect_language("scripts/deploy.sh") == "bash"

    def test_unknown_ext(self):
        assert detect_language("somefile.xyz") == "text"

    def test_no_extension(self):
        assert detect_language("somefile") == "text"


# ---------------------------------------------------------------------------
# filter_files — allowed paths
# ---------------------------------------------------------------------------


class TestFilterFilesAllowed:
    def test_python_file_allowed(self):
        result = filter_files([_file("app/main.py")])
        assert len(result.allowed) == 1
        assert not result.skipped

    def test_dockerfile_bare_allowed(self):
        result = filter_files([_file("Dockerfile", "FROM python:3.12\n")])
        assert len(result.allowed) == 1

    def test_yaml_allowed(self):
        result = filter_files([_file(".github/workflows/ci.yml", "on: push\n")])
        assert len(result.allowed) == 1

    def test_typescript_allowed(self):
        result = filter_files([_file("src/index.ts", "export {};\n")])
        assert len(result.allowed) == 1

    def test_readme_allowed(self):
        result = filter_files([_file("README.md", "# Project\n")])
        assert len(result.allowed) == 1

    def test_terraform_allowed(self):
        result = filter_files([_file("infra/main.tf", 'resource "aws_s3_bucket" "b" {}\n')])
        assert len(result.allowed) == 1


# ---------------------------------------------------------------------------
# filter_files — blocked paths
# ---------------------------------------------------------------------------


class TestFilterFilesBlocked:
    def test_node_modules_blocked(self):
        result = filter_files([_file("node_modules/lodash/index.js")])
        assert not result.allowed
        assert "node_modules" in list(result.skipped.values())[0]

    def test_dotenv_blocked(self):
        result = filter_files([_file(".env", "SECRET_KEY=abc")])
        assert not result.allowed
        assert "secret_or_credential" in list(result.skipped.values())[0]

    def test_dotenv_local_blocked(self):
        result = filter_files([_file(".env.local")])
        assert not result.allowed

    def test_pem_blocked(self):
        result = filter_files([_file("certs/server.pem", "-----BEGIN CERTIFICATE-----")])
        assert not result.allowed

    def test_id_rsa_blocked(self):
        result = filter_files([_file("~/.ssh/id_rsa")])
        assert not result.allowed

    def test_git_dir_blocked(self):
        result = filter_files([_file(".git/config", "[core]")])
        assert not result.allowed

    def test_pycache_blocked(self):
        result = filter_files([_file("app/__pycache__/main.cpython-313.pyc")])
        assert not result.allowed

    def test_dist_dir_blocked(self):
        result = filter_files([_file("dist/bundle.js")])
        assert not result.allowed

    def test_venv_blocked(self):
        result = filter_files([_file(".venv/lib/site-packages/requests/__init__.py")])
        assert not result.allowed

    def test_binary_ext_blocked(self):
        result = filter_files([_file("images/logo.png", "\x89PNG")])
        assert not result.allowed
        assert "unsupported_extension" in list(result.skipped.values())[0]

    def test_empty_content_skipped(self):
        result = filter_files([_file("app/empty.py", "   \n  ")])
        assert not result.allowed
        assert "empty_content" in list(result.skipped.values())[0]

    def test_unsupported_extension_blocked(self):
        result = filter_files([_file("data/model.pkl", "binary")])
        assert not result.allowed

    def test_mixed_allowed_and_blocked(self):
        files = [
            _file("src/main.py"),
            _file("node_modules/pkg/index.js"),
            _file(".env", "KEY=val"),
            _file("Dockerfile", "FROM node:20\n"),
        ]
        result = filter_files(files)
        allowed_paths = [f.path for f in result.allowed]
        assert "src/main.py" in allowed_paths
        assert "Dockerfile" in allowed_paths
        assert "node_modules/pkg/index.js" not in allowed_paths
        assert ".env" not in allowed_paths


# ---------------------------------------------------------------------------
# IndexableFile path validator (schema-level secret guard)
# ---------------------------------------------------------------------------


class TestIndexableFileValidator:
    def test_env_file_rejected_at_schema(self):
        with pytest.raises(Exception):
            IndexableFile(path=".env", content="SECRET=abc")

    def test_pem_rejected_at_schema(self):
        with pytest.raises(Exception):
            IndexableFile(path="cert.pem", content="---BEGIN---")

    def test_id_rsa_rejected_at_schema(self):
        with pytest.raises(Exception):
            IndexableFile(path="~/.ssh/id_rsa", content="ssh key")

    def test_normal_file_accepted_at_schema(self):
        f = IndexableFile(path="src/main.py", content="print('hi')")
        assert f.path == "src/main.py"


# ---------------------------------------------------------------------------
# chunk_file
# ---------------------------------------------------------------------------


class TestChunkFile:
    def test_small_file_produces_one_chunk(self):
        f = _file("README.md", "# Hello\nThis is a small file.\n")
        chunks = chunk_file("proj1", "owner/repo", f, chunk_size=600, chunk_overlap=80)
        assert len(chunks) == 1
        assert chunks[0].content.strip()

    def test_chunk_metadata_fields(self):
        f = _file("src/app.py", "def foo():\n    pass\n" * 20)
        chunks = chunk_file("proj1", "owner/repo", f, chunk_size=100, chunk_overlap=20)
        for i, chunk in enumerate(chunks):
            assert chunk.metadata.project_id == "proj1"
            assert chunk.metadata.repository == "owner/repo"
            assert chunk.metadata.file_path == "src/app.py"
            assert chunk.metadata.language == "python"
            assert chunk.metadata.chunk_index == i
            assert chunk.metadata.total_chunks_in_file == len(chunks)
            assert chunk.chunk_id  # non-empty

    def test_chunk_ids_are_unique(self):
        content = "line\n" * 500
        f = _file("big.py", content)
        chunks = chunk_file("proj1", "owner/repo", f, chunk_size=100, chunk_overlap=20)
        ids = [c.chunk_id for c in chunks]
        assert len(ids) == len(set(ids)), "chunk IDs must be unique"

    def test_different_projects_produce_different_chunk_ids(self):
        f = _file("app.py", "print('hello')\n")
        c1 = chunk_file("proj1", "repo", f)[0].chunk_id
        c2 = chunk_file("proj2", "repo", f)[0].chunk_id
        assert c1 != c2

    def test_large_file_is_split(self):
        content = "# comment\npass\n" * 300
        f = _file("big.py", content)
        chunks = chunk_file("proj1", "owner/repo", f, chunk_size=200, chunk_overlap=30)
        assert len(chunks) > 1

    def test_yaml_file_chunked(self):
        content = "apiVersion: apps/v1\nkind: Deployment\n" * 100
        f = _file("k8s/deploy.yaml", content)
        chunks = chunk_file("proj1", "repo", f, chunk_size=200, chunk_overlap=30)
        assert all(c.metadata.language == "yaml" for c in chunks)


# ---------------------------------------------------------------------------
# process_files (integration of filter + chunk)
# ---------------------------------------------------------------------------


class TestProcessFiles:
    def test_end_to_end_allowed_files(self):
        files = [
            _file("src/main.py", "def main():\n    pass\n"),
            _file("Dockerfile", "FROM python:3.12\nRUN pip install fastapi\n"),
            _file(".env", "SECRET=abc"),
            _file("node_modules/pkg/index.js", "module.exports={}"),
        ]
        chunks, skipped = process_files("proj1", "owner/repo", files)
        # .env and node_modules should be skipped
        assert ".env" in skipped
        assert "node_modules/pkg/index.js" in skipped
        # src/main.py and Dockerfile should produce chunks
        file_paths = {c.metadata.file_path for c in chunks}
        assert "src/main.py" in file_paths
        assert "Dockerfile" in file_paths

    def test_all_blocked_produces_empty_chunks(self):
        files = [_file(".env", "K=V"), _file("node_modules/x.js", "{}")]
        chunks, skipped = process_files("proj1", "repo", files)
        assert chunks == []
        assert len(skipped) == 2

    def test_commit_hash_propagated(self):
        f = IndexableFile(path="app.py", content="x=1\n", commit_hash="abc123")
        chunks, _ = process_files("proj1", "repo", [f])
        assert all(c.metadata.commit_hash == "abc123" for c in chunks)
