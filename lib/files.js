import fs from "node:fs/promises";
import path from "node:path";

export async function withFileSystemError(filePath, operation) {
  try {
    return await operation();
  } catch (error) {
    if (error && typeof error === "object" && !error.path) {
      error.path = filePath;
    }
    throw error;
  }
}

export async function listFiles(directory, { excludeDirectory } = {}) {
  const root = path.resolve(directory);
  const excluded = excludeDirectory ? path.resolve(excludeDirectory) : null;
  const files = [];
  const pending = [root];

  while (pending.length > 0) {
    const currentDirectory = pending.pop();
    const entries = await withFileSystemError(currentDirectory, () =>
      fs.readdir(currentDirectory, { withFileTypes: true }),
    );

    for (const entry of entries) {
      const filePath = path.join(currentDirectory, entry.name);
      if (excluded && isSameOrChild(filePath, excluded)) continue;

      if (entry.isDirectory()) {
        pending.push(filePath);
      } else if (entry.isFile()) {
        files.push(filePath);
      }
    }
  }

  return files;
}

export function isSameOrChild(candidatePath, directoryPath) {
  const relativePath = path.relative(directoryPath, candidatePath);
  return (
    relativePath === "" ||
    (relativePath !== ".." &&
      !relativePath.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relativePath))
  );
}

export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;

  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex++;
  }

  return `${value.toFixed(unitIndex === 0 ? 1 : 2)} ${units[unitIndex]}`;
}

export function describeFileError(error, filePath) {
  switch (error?.code) {
    case "ENOENT":
      return `File or directory not found: ${filePath}`;
    case "EACCES":
    case "EPERM":
      return `Permission denied: ${filePath}`;
    case "EISDIR":
      return `Expected a file but found a directory: ${filePath}`;
    case "ENOTDIR":
      return `A path component is not a directory: ${filePath}`;
    case "ENOSPC":
      return `Not enough disk space while processing: ${filePath}`;
    default:
      return `Unable to process ${filePath}: ${error?.message ?? String(error)}`;
  }
}
