// Runs before each test file. Phones keep the player's progress in the
// browser's "localStorage"; the tests have no browser, so this is a stand-in
// that keeps it in memory. It starts empty for every test file.
const store = new Map<string, string>();
const fake = {
  getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
  setItem: (key: string, value: string) => { store.set(key, String(value)); },
  removeItem: (key: string) => { store.delete(key); },
  clear: () => { store.clear(); },
  key: (i: number) => Array.from(store.keys())[i] ?? null,
  get length() { return store.size; },
};
Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true, writable: true });
