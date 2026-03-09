const fs = require("fs");
const path = require("path");

class JsonStore {
  constructor(filePath, fallbackValue) {
    this.filePath = filePath;
    this.fallbackValue = fallbackValue;
    this.ensureFile();
  }

  ensureFile() {
    const dirPath = path.dirname(this.filePath);

    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }

    if (!fs.existsSync(this.filePath)) {
      this.write(this.cloneFallback());
    }
  }

  cloneFallback() {
    return JSON.parse(JSON.stringify(this.fallbackValue));
  }

  read() {
    try {
      const raw = fs.readFileSync(this.filePath, "utf8");
      return raw.trim() ? JSON.parse(raw) : this.cloneFallback();
    } catch (error) {
      if (error.code === "ENOENT") {
        this.ensureFile();
        return this.cloneFallback();
      }

      throw error;
    }
  }

  write(value) {
    const tempPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(value, null, 2), "utf8");
    fs.renameSync(tempPath, this.filePath);
    return value;
  }

  update(mutator) {
    const current = this.read();
    const next = mutator(current);
    return this.write(next);
  }
}

module.exports = {
  JsonStore,
};
