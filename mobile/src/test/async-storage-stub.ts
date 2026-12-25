/** In-memory AsyncStorage replacement used by the Vitest (node) environment. */
const store = new Map<string, string>();

const AsyncStorageStub = {
  getItem: async (key: string) => store.get(key) ?? null,
  setItem: async (key: string, value: string) => {
    store.set(key, value);
  },
  removeItem: async (key: string) => {
    store.delete(key);
  },
  clear: async () => {
    store.clear();
  },
};

export default AsyncStorageStub;
