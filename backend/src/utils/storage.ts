import fs from 'fs';
import path from 'path';
import { env } from '../config/env';

class DiskStorageService {
  private baseDir: string;

  constructor() {
    this.baseDir = path.resolve(env.UPLOAD_DIR);
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }
  }

  private getSecurePath(key: string): string {
    const resolvedPath = path.resolve(this.baseDir, key);
    const relative = path.relative(this.baseDir, resolvedPath);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new Error('Path traversal detected');
    }
    return resolvedPath;
  }

  async saveFile(key: string, data: Buffer): Promise<string> {
    const filePath = this.getSecurePath(key);
    const dir = path.dirname(filePath);

    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    await fs.promises.writeFile(filePath, data);
    return filePath;
  }

  getFilePath(key: string): string {
    return this.getSecurePath(key);
  }

  fileExists(filePath: string): boolean {
    return fs.existsSync(filePath);
  }

  async deleteFile(key: string): Promise<void> {
    const filePath = this.getSecurePath(key);
    try {
      await fs.promises.unlink(filePath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw err;
      }
    }
  }
}

export const storageService = new DiskStorageService();
