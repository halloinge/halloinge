import { z } from 'zod';
import { isSupportedRadioStationId } from './radioStations.js';

const buttonFields = z.object({
  name: z.string().trim().min(1).max(28),
  image: z.string().max(200000).regex(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/).optional(),
  action: z.enum(['call', 'radio', 'photos', 'tv-guide']),
  target: z.string().max(48).optional(),
});

function validTarget({ action, target }: { action: string; target?: string }) {
  if (action === 'book') return z.string().uuid().safeParse(target).success;
  if (action === 'app') return ['weather', 'music-making', 'painting', 'sudoku', 'word-guess', 'clock'].includes(target ?? '');
  if (action === 'spotify') return Boolean(target && /^[a-zA-Z0-9]{22}$/.test(target));
  if (action === 'photos') return target === undefined || z.string().uuid().safeParse(target).success;
  if (action === 'tv-guide') return target === 'ard' || target === 'zdf';
  if (action === 'radio') return isSupportedRadioStationId(target);
  return Boolean(target && (/^[a-f0-9]{24}$/i.test(target) || z.string().uuid().safeParse(target).success));
}

export const photoButtonsSchema = z.array(buttonFields.refine(validTarget)).max(4);
export const cardsSchema = z.array(buttonFields.extend({
  uid: z.string().regex(/^(?:[A-F0-9]{8}|[A-F0-9]{14}|[A-F0-9]{16}|[A-F0-9]{20})$/),
  action: z.enum(['call', 'radio', 'photos', 'spotify', 'app', 'book']),
}).refine(validTarget)).max(8).refine(items => new Set(items.map(item => item.uid)).size === items.length);

export const CONTROLLER_ACTIONS = ['back', 'select', 'next', 'previous', 'assistant', 'readSelection', 'none'] as const;

export type ControllerAction = (typeof CONTROLLER_ACTIONS)[number];

export type ControllerSettings = {
  cards?: z.infer<typeof cardsSchema>;
  photoButtons?: z.infer<typeof photoButtonsSchema>;
  enabled: boolean;
  bindings: {
    topLeft: ControllerAction;
    topRight: ControllerAction;
    rotateClockwise: ControllerAction;
    rotateCounterClockwise: ControllerAction;
    knobPress: ControllerAction;
  };
};

export const DEFAULT_CONTROLLER_SETTINGS: ControllerSettings = {
  enabled: false,
  bindings: {
    topLeft: 'assistant',
    topRight: 'select',
    rotateClockwise: 'next',
    rotateCounterClockwise: 'previous',
    knobPress: 'back',
  },
};

const ACTION_SET = new Set<string>(CONTROLLER_ACTIONS);

const configuredAction = (value: unknown, fallback: ControllerAction): ControllerAction =>
  typeof value === 'string' && ACTION_SET.has(value) ? (value as ControllerAction) : fallback;

export const configuredControllerSettings = (value: unknown): ControllerSettings => {
  const controller = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const bindingsValue = controller.bindings;
  const bindings =
    bindingsValue && typeof bindingsValue === 'object' ? (bindingsValue as Record<string, unknown>) : {};

  const cards = cardsSchema.safeParse(controller.cards);
  const buttons = photoButtonsSchema.safeParse(controller.photoButtons);
  return {
    ...(cards.success && cards.data.length ? { cards: cards.data } : {}),
    ...(buttons.success && buttons.data.length ? { photoButtons: buttons.data } : {}),
    enabled: controller.enabled === true,
    bindings: {
      topLeft: configuredAction(bindings.topLeft, DEFAULT_CONTROLLER_SETTINGS.bindings.topLeft),
      topRight: configuredAction(bindings.topRight, DEFAULT_CONTROLLER_SETTINGS.bindings.topRight),
      rotateClockwise: configuredAction(
        bindings.rotateClockwise,
        DEFAULT_CONTROLLER_SETTINGS.bindings.rotateClockwise
      ),
      rotateCounterClockwise: configuredAction(
        bindings.rotateCounterClockwise,
        DEFAULT_CONTROLLER_SETTINGS.bindings.rotateCounterClockwise
      ),
      knobPress: configuredAction(bindings.knobPress, DEFAULT_CONTROLLER_SETTINGS.bindings.knobPress),
    },
  };
};
