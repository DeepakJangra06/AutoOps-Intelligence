import type {
  ProjectType,
  FrontendProfile,
  BackendProfile,
  DatabaseProfile,
  DevOpsProfile,
  StructuredAnalysisResult,
} from "@autoops/shared-types";

export interface AnalysisContext {
  blobPaths: string[];
  metadata?: {
    description?: string | null;
    defaultBranch?: string;
    stars?: number;
    topics?: string[];
    isPrivate?: boolean;
    language?: string | null;
  };
  getFileContent: (filePath: string) => Promise<string | null>;
}

export interface IDetector<T> {
  name: string;
  detect(context: AnalysisContext): Promise<T>;
}

export interface LanguageResult {
  languages: string[];
}

export interface FrontendResult {
  frontend: FrontendProfile;
}

export interface BackendResult {
  backend: BackendProfile;
}

export interface DatabaseResult {
  database: DatabaseProfile;
}

export interface PackageManagerResult {
  packageManagers: string[];
}

export interface BuildToolResult {
  buildTools: string[];
}

export interface DevOpsResult {
  devops: DevOpsProfile;
}

export type {
  ProjectType,
  FrontendProfile,
  BackendProfile,
  DatabaseProfile,
  DevOpsProfile,
  StructuredAnalysisResult,
};
