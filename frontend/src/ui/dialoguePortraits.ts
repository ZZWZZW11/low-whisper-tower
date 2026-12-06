import mayor from '../assets/portraits/N01.png';
import he from '../assets/portraits/N02.png';
import bai from '../assets/portraits/N03.png';
import qi from '../assets/portraits/N04.png';
import liu from '../assets/portraits/N05.png';
import shao from '../assets/portraits/N06.png';
import type { Resident } from '../seven/client';

export const dialoguePortraits = {
  N01: mayor, N02: he, N03: bai, N04: qi, N05: liu, N06: shao,
} satisfies Record<Resident, string>;
