import type { FormationKind } from '../../../model';
import type { Builder } from '../stage';
import { commons, courtyard, stair, terrace } from './gardens';
import { crown, monolith, relay, skybridge, skyport } from './heights';
import { arch, canyon, nightmarket } from './streets';
import { lagoon, orbital, pier, stilt } from './water';

export const BUILDERS: Record<FormationKind, Builder> = {
  courtyard,
  commons,
  lagoon,
  orbital,
  arch,
  skybridge,
  stilt,
  canyon,
  pier,
  nightmarket,
  crown,
  relay,
  skyport,
  terrace,
  stair,
  monolith,
};
