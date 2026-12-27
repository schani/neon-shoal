import type { FormationKind } from '../model';

interface Lore {
  name: string;
  /** Before discovery: a nudge, never the recipe. */
  hint: string;
  /** After. */
  text: string;
}

export const CODEX: Record<FormationKind, Lore> = {
  courtyard: {
    name: 'Courtyard',
    hint: 'Leave a small patch of deck alone, and let the buildings close in on it.',
    text: 'Four walls and no ceiling. Someone brought a grow-lamp, someone else brought a chair, and now it is a garden.',
  },
  commons: {
    name: 'The Commons',
    hint: 'A courtyard that refused to stay small.',
    text: 'Grass, trees and a pool, walled in on every side. The only place in town where nothing is for sale.',
  },
  lagoon: {
    name: 'Lagoon',
    hint: 'The sea behaves differently when it can’t find the way out.',
    text: 'Cut off from the open water, the pool went still. Somebody sank a few lamps in it, and the carp have opinions about that.',
  },
  arch: {
    name: 'Lantern Arch',
    hint: 'A street can go under a building as well as around it.',
    text: 'A roof over the street, a string of lanterns, and by nightfall a noodle bar nobody remembers opening.',
  },
  skybridge: {
    name: 'Skybridge',
    hint: 'Two towers, and a room that belongs to neither.',
    text: 'Struts below, cables above, warm glass on both sides. People slow down in the middle. Everyone does.',
  },
  canyon: {
    name: 'Neon Canyon',
    hint: 'Keep the street narrow and let both sides grow.',
    text: 'So deep the sky is a line. Cables cross it, signs lean over it, steam fills the rest.',
  },
  crown: {
    name: 'Crown',
    hint: 'One tower, unmistakably above its neighbours.',
    text: 'The tallest thing around, and it knows. A mast, its stays, red lights that pilots steer by and, with luck, a face over the roofs.',
  },
  relay: {
    name: 'Relay',
    hint: 'A tall house on a very small island, away from everyone.',
    text: 'Nobody else out here, so it keeps a light on for everyone. The beam sweeps the whole city and lands on no one for long.',
  },
  nightmarket: {
    name: 'Night Market',
    hint: 'Where three districts look out on the same street, someone will set up a stall.',
    text: 'Three districts, one street, no agreement on prices. Awnings up at dusk, down when the soup runs out.',
  },
  terrace: {
    name: 'Rooftop Bath',
    hint: 'A roof can be private too, if everything around it is taller.',
    text: 'Hot water under an open sky, hidden by taller walls. Leave your shoes and your opinions at the hatch.',
  },
  skyport: {
    name: 'Skyport',
    hint: 'High, flat, broad, and with a clear way in.',
    text: 'Room enough to land, so they do. The lights on the pad are for the pilots; the view is for everybody else.',
  },
  stair: {
    name: 'The Climb',
    hint: 'Neighbours, each one floor above the last.',
    text: 'Roof after roof, planters spilling from one to the next, and rain running down the lot like a tune.',
  },
  pier: {
    name: 'Pier',
    hint: 'One lonely bit of deck, sticking out into the water.',
    text: 'A jetty, two boats and a man who has been about to catch something for hours.',
  },
  stilt: {
    name: 'Stilt House',
    hint: 'A room can hold on with one hand and lean out over the sea.',
    text: 'Nothing beneath it but water, nets and a hammock. Sleeps best in bad weather.',
  },
  monolith: {
    name: 'Monolith',
    hint: 'Same height, same colour, same district, side by side and very tall.',
    text: 'So big and so blank that somebody sold it. The advert is taller than most buildings.',
  },
  orbital: {
    name: 'The Whale',
    hint: 'An island, in a lagoon, in a city, in the sea.',
    text: 'She comes up at night and circles the island, all light and no weight. Nobody has worked out who switched her on.',
  },
};
