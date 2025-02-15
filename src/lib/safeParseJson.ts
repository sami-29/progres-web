function safeParseJson<T>(json: string): T | null {
  try {
    return JSON.parse(json) as T;
  } catch (_) {
    return null;
  }
}

export default safeParseJson;
