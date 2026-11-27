import type { WordEntry } from './wordBankTypes.ts';
import { WORD_BANK_PART_1 } from './wordBankData1.ts';
import { WORD_BANK_PART_2 } from './wordBankData2.ts';
import { WORD_BANK_PART_3 } from './wordBankData3.ts';

export const CURATED_WORD_BANK: WordEntry[] = [
  ...WORD_BANK_PART_1,
  ...WORD_BANK_PART_2,
  ...WORD_BANK_PART_3,
];

export const CURATED_CATEGORIES: string[] = [
  'Geography',
  'Food',
  'Countries',
  'Cities',
  'History',
  'Science',
  'Medicine',
  'Animals',
  'Objects',
  'Movies',
  'General Knowledge',
];
