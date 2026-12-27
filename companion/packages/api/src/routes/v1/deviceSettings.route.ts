import { ApiError, Device, User, catchAsync, createDevicesRoute, type RouteSpec } from '@internetderdinge/api';
import { z } from 'zod';

const settings = z.object({
  organization: z.string().optional(),
  patient: z.string().regex(/^[a-f0-9]{24}$/).nullable().optional(),
  meta: z.object({ name: z.string().trim().max(120).optional() }).optional(),
});

// Keep the shared validation and permission checks. Its default handlers
// also read and update an external IoT shadow, which paired devices don't have.
function withLocalSettings(spec: RouteSpec): RouteSpec {
  if (spec.path !== '/:deviceId' || !['get', 'post', 'patch'].includes(spec.method)) return spec;
  return {
    ...spec,
    handler: catchAsync(async (req, res, next) => {
      const device = await Device.findById(req.params.deviceId);
      if (!device) throw new ApiError(404, 'Device not found');
      if (device.kind !== 'avatarmediki') return spec.handler(req, res, next);
      if (spec.method === 'get') return res.send(device);

      const parsed = settings.safeParse(req.body);
      if (!parsed.success) throw new ApiError(400, 'Invalid device settings');
      const { organization, patient, meta } = parsed.data;
      if (organization !== undefined && organization !== String(device.organization)) {
        throw new ApiError(403, 'Invalid device organization');
      }
      if (patient && !(await User.exists({ _id: patient, organization: device.organization }))) {
        throw new ApiError(403, 'Invalid patient assignment');
      }
      if (patient !== undefined) device.set('patient', patient);
      if (meta?.name !== undefined) device.meta = { ...device.meta, name: meta.name };
      await device.save();
      res.send(device);
    }),
  };
}

export default createDevicesRoute({
  routeSpecs: (specs) => specs.map(withLocalSettings),
  // The shared package already registers these same endpoints on import.
  includeInDocs: () => false,
});
