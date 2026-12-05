// Emoji reactions players can spam during a game. Shared by the server and the phones.
export const EMOJIS = ["😂", "🔥", "😱", "😡", "😭", "👏", "😎", "🙏", "🤯", "💀"] as const;

export type Reaction = { id: string; color: string; emoji: string; t: number };
