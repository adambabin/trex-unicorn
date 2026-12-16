// What the game screen and the buttons-and-hearts layer both need to know.

import { HeroKind, Input, World, noInput } from './sim/world';

export const session = {
  world: new World(),
  /** 0 = the player is the T-Rex, 1 = the player is the Unicorn. */
  player: 0,
  input: noInput() as Input,
  /** True once someone has touched the screen, so the on-screen stick is shown. */
  touch: false,
  onEnd: (_won: boolean) => {},
};

export function newRound(kind: HeroKind) {
  session.world = new World();
  session.player = kind === 'trex' ? 0 : 1;
  session.input = noInput();
}
