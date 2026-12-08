import { RefreshToken } from '../modules/auth/entities/refresh-token.entity';
import { Location } from '../modules/locations/entities/location.entity';
import { Organization } from '../modules/organizations/entities/organization.entity';
import { User } from '../modules/users/entities/user.entity';

/** Every entity registered with the TypeORM data source. Add new entities here. */
export const entities = [Organization, Location, User, RefreshToken];
