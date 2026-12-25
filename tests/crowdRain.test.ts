import { describe, vi } from 'vitest';
import { streets } from './crowd';

vi.setConfig({ testTimeout: 240_000 });
describe('people in the streets, rain', () => streets(1));
