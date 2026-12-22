import './style.css';
import { Globe } from './globe';
import { samples } from './samples';
import { LocalStore } from './store';
import { startUi } from './ui';

const globe = new Globe(document.querySelector<HTMLCanvasElement>('#globe')!);
startUi(document.querySelector<HTMLElement>('#ui')!, globe, new LocalStore(samples));
