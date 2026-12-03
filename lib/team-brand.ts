import directory from './data/team-directory.json';
import spellings from './data/team-names.json';
import {createTeamIdentity} from './team-identity.mjs';

export const teamDirectory = directory;
const identity = createTeamIdentity(directory, spellings);
export const {brand: teamBrand, name: currentTeamName, slug: teamSlug} = identity;
