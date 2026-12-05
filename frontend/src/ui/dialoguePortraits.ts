import mayor from '../../../项目资料/美术设计/试玩修订版/对话立绘/N01.png';
import he from '../../../项目资料/美术设计/试玩修订版/对话立绘/N02.png';
import bai from '../../../项目资料/美术设计/试玩修订版/对话立绘/N03.png';
import qi from '../../../项目资料/美术设计/试玩修订版/对话立绘/N04.png';
import liu from '../../../项目资料/美术设计/试玩修订版/对话立绘/N05.png';
import shao from '../../../项目资料/美术设计/试玩修订版/对话立绘/N06.png';
import type { Resident } from '../seven/client';

export const dialoguePortraits = {
  N01: mayor, N02: he, N03: bai, N04: qi, N05: liu, N06: shao,
} satisfies Record<Resident, string>;
