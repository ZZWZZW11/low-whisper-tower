import { dialoguePortraits } from '../ui/dialoguePortraits';
import { people, type Resident } from './client';

export default function Portrait({ id }: { id: Resident }) {
  return <figure className="seven-portrait">
    <img src={dialoguePortraits[id]} alt={`${people[id]}半身立绘`} />
  </figure>;
}
