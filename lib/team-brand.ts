import directory from './data/team-directory.json';
import {createTeamIdentity} from './team-identity.mjs';

export const teamDirectory = directory;
const identity = createTeamIdentity(directory);
export const {brand: teamBrand, name: currentTeamName, slug: teamSlug} = identity;
