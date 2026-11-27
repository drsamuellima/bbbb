import type { Difficulty } from '../shared/types.ts';

export interface WordMcqTemplate {
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
}

export interface WordEntry {
  id: string;
  word: string;
  category: string;
  difficulty: Difficulty;
  hints: [string, string, string, string, string];
  aliases: string[];
  attributes: Record<string, string | boolean | number>;
  mcqs: WordMcqTemplate[];
  explanation: string;
}
