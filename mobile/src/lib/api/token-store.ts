/** Where the two tokens live. The app talks to this interface so tests can use memory and the phone uses the keychain. */
export interface TokenStore {
  read(): Promise<Tokens | null>;
  write(tokens: Tokens): Promise<void>;
  clear(): Promise<void>;
}

export type Tokens = { access: string; refresh: string };

export function memoryTokenStore(initial: Tokens | null = null): TokenStore {
  let held = initial;
  return {
    read: async () => held,
    write: async (tokens) => {
      held = tokens;
    },
    clear: async () => {
      held = null;
    },
  };
}
