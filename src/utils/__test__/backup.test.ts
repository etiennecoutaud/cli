import fs from 'fs';
import path from 'path';
import { backupDirectory, BACKUP_DIRECTORY_SUFFIX } from '../backup';
import { getDirectoryMd5Hash } from '../files';

describe('backupDirectory', () => {
  const mockBasePath = path.join(__dirname, 'mocks/workspace/example');
  const testBackupPath = path.join(__dirname, 'mocks/test-backup');
  const testBackupWithSuffix = `${testBackupPath}${BACKUP_DIRECTORY_SUFFIX}`;

  // Clean up any existing backup directories before and after tests
  beforeEach(() => {
    if (fs.existsSync(testBackupPath)) {
      fs.rmSync(testBackupPath, { recursive: true, force: true });
    }
    if (fs.existsSync(testBackupWithSuffix)) {
      fs.rmSync(testBackupWithSuffix, { recursive: true, force: true });
    }
  });

  afterEach(() => {
    if (fs.existsSync(testBackupPath)) {
      fs.rmSync(testBackupPath, { recursive: true, force: true });
    }
    if (fs.existsSync(testBackupWithSuffix)) {
      fs.rmSync(testBackupWithSuffix, { recursive: true, force: true });
    }
  });

  it('should create a backup directory with all files', async () => {
    await backupDirectory({
      sourceDirectory: mockBasePath,
      backupDirectory: testBackupPath,
    });

    // Verify backup directory exists
    expect(fs.existsSync(testBackupPath)).toBe(true);

    // Verify all expected files are copied
    expect(fs.existsSync(path.join(testBackupPath, 'index.html'))).toBe(true);
    expect(fs.existsSync(path.join(testBackupPath, '.gitignore'))).toBe(true);
    expect(fs.existsSync(path.join(testBackupPath, 'other/myfile.csv'))).toBe(
      true
    );
    expect(fs.existsSync(path.join(testBackupPath, 'other/.gitignore'))).toBe(
      true
    );
  });

  it('should create backup with suffix when provided', async () => {
    await backupDirectory({
      sourceDirectory: mockBasePath,
      backupDirectory: testBackupPath,
      backupDirectorySuffix: BACKUP_DIRECTORY_SUFFIX,
    });

    // Verify backup directory with suffix exists
    expect(fs.existsSync(testBackupWithSuffix)).toBe(true);
    expect(fs.existsSync(testBackupPath)).toBe(false);

    // Verify files are in the suffixed directory
    expect(fs.existsSync(path.join(testBackupWithSuffix, 'index.html'))).toBe(
      true
    );
  });

  it('should verify backup integrity with matching file counts', async () => {
    await backupDirectory({
      sourceDirectory: mockBasePath,
      backupDirectory: testBackupPath,
    });

    // Get file lists from source and backup
    const sourceHash = getDirectoryMd5Hash({ directoryPath: mockBasePath });
    const backupHash = getDirectoryMd5Hash({ directoryPath: testBackupPath });

    // File counts should match
    expect(sourceHash.fileHashes.size).toBe(backupHash.fileHashes.size);

    // All source files should exist in backup
    for (const relativePath of sourceHash.fileHashes.keys()) {
      expect(fs.existsSync(path.join(testBackupPath, relativePath))).toBe(true);
    }
  });

  it('should skip backup if valid backup already exists', async () => {
    // Create first backup
    await backupDirectory({
      sourceDirectory: mockBasePath,
      backupDirectory: testBackupPath,
    });

    const firstBackupTime = fs.statSync(testBackupPath).mtimeMs;

    // Wait a bit to ensure different timestamp if recreated
    await new Promise((resolve) => setTimeout(resolve, 100));

    // Attempt second backup - should skip
    await backupDirectory({
      sourceDirectory: mockBasePath,
      backupDirectory: testBackupPath,
    });

    const secondBackupTime = fs.statSync(testBackupPath).mtimeMs;

    // Backup should not be recreated (timestamp should be the same)
    expect(firstBackupTime).toBe(secondBackupTime);
  });

  it('should skip backup for empty source directory', async () => {
    const emptySourcePath = path.join(__dirname, 'mocks/empty-source');

    // Create empty source directory
    fs.mkdirSync(emptySourcePath, { recursive: true });

    try {
      await backupDirectory({
        sourceDirectory: emptySourcePath,
        backupDirectory: testBackupPath,
      });

      // Backup should be skipped for empty directory
      expect(fs.existsSync(testBackupPath)).toBe(false);
    } finally {
      // Clean up
      fs.rmSync(emptySourcePath, { recursive: true, force: true });
    }
  });

  it('should throw error if source is not a directory', async () => {
    const filePath = path.join(mockBasePath, 'index.html');

    await expect(
      backupDirectory({
        sourceDirectory: filePath,
        backupDirectory: testBackupPath,
      })
    ).rejects.toThrow('Source path is not a directory');
  });

  it('should throw error if backup exists but is invalid', async () => {
    const invalidBackupPath = testBackupPath;

    // Create a backup first
    await backupDirectory({
      sourceDirectory: mockBasePath,
      backupDirectory: invalidBackupPath,
    });

    // Modify the backup to make it invalid (delete a file)
    fs.unlinkSync(path.join(invalidBackupPath, 'index.html'));

    // Attempt to backup again - should throw error
    await expect(
      backupDirectory({
        sourceDirectory: mockBasePath,
        backupDirectory: invalidBackupPath,
      })
    ).rejects.toThrow('Backup directory already exists but is invalid');
  });

  it('should preserve directory structure with nested folders', async () => {
    await backupDirectory({
      sourceDirectory: mockBasePath,
      backupDirectory: testBackupPath,
    });

    // Verify nested directory structure is preserved
    expect(fs.existsSync(path.join(testBackupPath, 'other'))).toBe(true);
    expect(fs.statSync(path.join(testBackupPath, 'other')).isDirectory()).toBe(
      true
    );
    expect(fs.existsSync(path.join(testBackupPath, 'other/myfile.csv'))).toBe(
      true
    );
  });

  it('should preserve file contents during backup', async () => {
    await backupDirectory({
      sourceDirectory: mockBasePath,
      backupDirectory: testBackupPath,
    });

    // Read and compare file contents
    const sourceContent = fs.readFileSync(
      path.join(mockBasePath, 'index.html'),
      'utf8'
    );
    const backupContent = fs.readFileSync(
      path.join(testBackupPath, 'index.html'),
      'utf8'
    );

    expect(sourceContent).toBe(backupContent);
  });

  it('should use default suffix constant correctly', () => {
    expect(BACKUP_DIRECTORY_SUFFIX).toBe('.bak');
  });
});
