import fs from 'fs';
import path from 'path';
import { getDirectoryMd5Hash } from './files';

export const BACKUP_DIRECTORY_SUFFIX = '.bak';

interface BackupOptions {
  sourceDirectory: string;
  backupDirectory: string;
  backupDirectorySuffix?: string;
}

/**
 * Copies only the files that are tracked (not ignored) from source to destination
 * @param sourceDirectory - Source directory path
 * @param destinationDirectory - Destination directory path
 * @param fileHashes - Map of relative file paths to copy
 */
async function copyTrackedFiles(
  sourceDirectory: string,
  destinationDirectory: string,
  fileHashes: Map<string, string>
): Promise<void> {
  for (const relativePath of fileHashes.keys()) {
    const sourcePath = path.join(sourceDirectory, relativePath);
    const destPath = path.join(destinationDirectory, relativePath);

    // Create destination directory if it doesn't exist
    await fs.promises.mkdir(path.dirname(destPath), { recursive: true });

    // Copy file
    await fs.promises.copyFile(sourcePath, destPath);
  }
}

/**
 * Verifies backup integrity by comparing file contents
 * @param sourceDirectory - Source directory path
 * @param sourceFileHashes - Map of source file paths (for file list)
 * @param backupDirectory - Backup directory path
 * @returns True if backup is valid
 */
async function verifyBackupIntegrity(
  sourceDirectory: string,
  sourceFileHashes: Map<string, string>,
  backupDirectory: string
): Promise<boolean> {
  const crypto = await import('crypto');

  for (const relativePath of sourceFileHashes.keys()) {
    const sourceFilePath = path.join(sourceDirectory, relativePath);
    const backupFilePath = path.join(backupDirectory, relativePath);

    // Check if file exists in backup
    if (!fs.existsSync(backupFilePath)) {
      return false;
    }

    // Compute content hash of both files
    const sourceContent = await fs.promises.readFile(sourceFilePath);
    const backupContent = await fs.promises.readFile(backupFilePath);

    const sourceHash = crypto
      .createHash('md5')
      .update(sourceContent)
      .digest('hex');
    const backupHash = crypto
      .createHash('md5')
      .update(backupContent)
      .digest('hex');

    // Compare hashes
    if (sourceHash !== backupHash) {
      return false;
    }
  }

  return true;
}

/**
 * Checks if a valid backup already exists by comparing file contents
 * @param sourceDirectory - The source directory path
 * @param backupDirectory - The backup directory path
 * @returns True if a valid backup exists with matching content, false otherwise
 */
function isValidBackupExists(
  sourceDirectory: string,
  backupDirectory: string
): boolean {
  try {
    // Check if backup directory exists
    if (!fs.existsSync(backupDirectory)) {
      return false;
    }

    // Verify it's a directory
    const backupStats = fs.statSync(backupDirectory);
    if (!backupStats.isDirectory()) {
      return false;
    }

    // Get source file hashes
    const sourceHash = getDirectoryMd5Hash({ directoryPath: sourceDirectory });

    // If source directory is empty, no need for backup
    if (sourceHash.fileHashes.size === 0) {
      return true; // Skip backup for empty directories
    }

    // Check if all source files exist in backup with matching content
    const crypto = require('crypto');
    for (const relativePath of sourceHash.fileHashes.keys()) {
      const sourceFilePath = path.join(sourceDirectory, relativePath);
      const backupFilePath = path.join(backupDirectory, relativePath);

      // Check if file exists in backup
      if (!fs.existsSync(backupFilePath)) {
        return false;
      }

      // Compare file contents
      const sourceContent = fs.readFileSync(sourceFilePath);
      const backupContent = fs.readFileSync(backupFilePath);

      const sourceContentHash = crypto
        .createHash('md5')
        .update(sourceContent)
        .digest('hex');
      const backupContentHash = crypto
        .createHash('md5')
        .update(backupContent)
        .digest('hex');

      if (sourceContentHash !== backupContentHash) {
        return false;
      }
    }

    return true;
  } catch (error) {
    // If any error occurs, assume backup doesn't exist or is invalid
    return false;
  }
}

/**
 * Backs up a directory to a new location with an optional suffix
 * @param options - Backup configuration options
 * @returns Promise that resolves when backup is complete
 */
export async function backupDirectory(options: BackupOptions): Promise<void> {
  const { sourceDirectory, backupDirectory, backupDirectorySuffix } = options;

  try {
    // Verify source directory exists
    const sourceStats = await fs.promises.stat(sourceDirectory);
    if (!sourceStats.isDirectory()) {
      throw new Error(`Source path is not a directory: ${sourceDirectory}`);
    }

    // Create backup directory name with suffix
    const backupPath = backupDirectorySuffix
      ? `${backupDirectory}${backupDirectorySuffix}`
      : backupDirectory;

    console.log(`Backing up from ${sourceDirectory} to ${backupPath}...`);

    // Compute hash of source directory to check if it's empty
    const sourceHash = getDirectoryMd5Hash({ directoryPath: sourceDirectory });

    // Skip backup for empty directories
    if (sourceHash.fileHashes.size === 0) {
      console.log('✓ Source directory is empty. Skipping backup.');
      return;
    }

    // Check if a valid backup already exists
    if (isValidBackupExists(sourceDirectory, backupPath)) {
      console.log('✓ Valid backup already exists. Skipping backup.');
      return;
    }

    // Check if backup directory already exists (but invalid)
    if (fs.existsSync(backupPath)) {
      throw new Error(
        `Backup directory already exists but is invalid: ${backupPath}`
      );
    }

    // Copy only the tracked files (respecting .gitignore)
    await copyTrackedFiles(sourceDirectory, backupPath, sourceHash.fileHashes);

    // Verify backup integrity by comparing individual file contents
    console.log('Verifying backup integrity...');
    const isValid = await verifyBackupIntegrity(
      sourceDirectory,
      sourceHash.fileHashes,
      backupPath
    );

    if (!isValid) {
      throw new Error(
        'Backup verification failed: one or more files do not match'
      );
    }

    console.log('✓ Backup integrity verified successfully.');
    console.log('Backup complete.');
  } catch (error) {
    throw new Error(
      `Backup failed: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}
