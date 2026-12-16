import { MemoryRepo } from '../src/repo';
import { describeRepo } from './repoContract';

describeRepo('MemoryRepo', async () => new MemoryRepo());
