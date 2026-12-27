import { z } from 'zod';

// Six uppercase hexadecimal byte pairs separated by colons.
export const puckAddressSchema = z.string().regex(/^(?:[0-9A-F][0-9A-F]:){5}[0-9A-F]{2}$/);
