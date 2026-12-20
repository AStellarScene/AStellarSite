// Registry of all auditionable music engines.
// Newest pass appears at the top; all prior passes remain below for reference.

// Master engine (integrated into the homepage liquid hero)
import * as astellarMaster from './engine-master.js';

// Pass 04: Voice-led macro arcs, shimmer return, felt-bell counter-line
import * as astralCathedral from './engine-12-astral-cathedral.js';
import * as deepTelemetry from './engine-13-deep-telemetry.js';
import * as kineticHalo from './engine-14-kinetic-halo.js';

// Pass 03: Orbital Polyrhythm × Velvet Arcs × Event Horizon
import * as velvetOrbit from './engine-09-velvet-orbit.js';
import * as orbitalHorizon from './engine-10-orbital-horizon.js';
import * as prismDrive from './engine-11-prism-drive.js';

// Pass 02: Velvet Arcs × Event Horizon
import * as velvetHorizon from './engine-06-velvet-horizon.js';
import * as eventArcs from './engine-07-event-arcs.js';
import * as eclipseDrive from './engine-08-eclipse-drive.js';

// Pass 01 archive (favorites first)
import * as velvetArcs from './engine-04-velvet.js';
import * as eventHorizon from './engine-03-horizon.js';
import * as orbitalPolyrhythm from './engine-02-orbital.js';
import * as nocturneVox from './engine-01-nocturne.js';
import * as glassHymn from './engine-05-glass-hymn.js';

export const ENGINES = [
  astellarMaster,
  astralCathedral,
  deepTelemetry,
  kineticHalo,
  velvetOrbit,
  orbitalHorizon,
  prismDrive,
  velvetHorizon,
  eventArcs,
  eclipseDrive,
  velvetArcs,
  eventHorizon,
  orbitalPolyrhythm,
  nocturneVox,
  glassHymn
];

export const ENGINE_BY_ID = Object.fromEntries(ENGINES.map(e => [e.meta.id, e]));
