/** Serialize JSON data deterministically, sorting object keys recursively. */
export function canonicalJson(value: unknown): string {
  const ancestors = new Set<object>();

  const serialize = (item: unknown): string => {
    if (item === null) {
      return "null";
    }
    if (typeof item === "string" || typeof item === "boolean") {
      return JSON.stringify(item);
    }
    if (typeof item === "number") {
      if (!Number.isFinite(item)) {
        throw new TypeError("Canonical JSON does not accept non-finite numbers.");
      }
      return JSON.stringify(item);
    }
    if (typeof item !== "object") {
      throw new TypeError("Canonical JSON accepts only JSON-compatible values.");
    }
    if (ancestors.has(item)) {
      throw new TypeError("Canonical JSON does not accept circular references.");
    }

    ancestors.add(item);
    try {
      if (Array.isArray(item)) {
        if (Object.getOwnPropertySymbols(item).length > 0) {
          throw new TypeError("Canonical JSON does not accept symbol properties.");
        }
        const keys = Object.keys(item);
        if (keys.length !== item.length || keys.some((key, index) => key !== String(index))) {
          throw new TypeError("Canonical JSON does not accept sparse arrays or extra array properties.");
        }
        return `[${item.map((entry) => serialize(entry)).join(",")}]`;
      }

      const prototype = Object.getPrototypeOf(item);
      if (prototype !== Object.prototype && prototype !== null) {
        throw new TypeError("Canonical JSON accepts only plain objects.");
      }
      if (Object.getOwnPropertySymbols(item).length > 0) {
        throw new TypeError("Canonical JSON does not accept symbol properties.");
      }

      const record = item as Record<string, unknown>;
      const keys = Object.keys(record).sort();
      const entries = keys.map((key) => {
        const descriptor = Object.getOwnPropertyDescriptor(record, key);
        if (!descriptor || !("value" in descriptor)) {
          throw new TypeError("Canonical JSON does not accept accessor properties.");
        }
        return `${JSON.stringify(key)}:${serialize(descriptor.value)}`;
      });
      return `{${entries.join(",")}}`;
    } finally {
      ancestors.delete(item);
    }
  };

  return serialize(value);
}