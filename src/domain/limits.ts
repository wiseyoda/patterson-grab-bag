/** Input limits shared by validation, the database layer and the UI's character counters. */
export const LIMITS = {
  eventName: 80,
  budget: 40,
  rules: 2_000,
  participantName: 60,
  phone: 32,
  wishlist: 1_000,
  /** People per exchange. Generous for a family or an office; keeps draws and emails bounded. */
  participants: 100,
  /** Characters accepted by the "paste a list" box. */
  rosterPaste: 20_000,
} as const;
