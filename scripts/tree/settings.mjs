/* Everything worth tweaking about the tree. Distances are in metres, times in seconds. */
export const TOTAL_DRONES = 15947;   // the Guinness record count
export const LINE_DRONES = 2500;     // drones on the roots, trunk and branches; the crown gets the rest
export const STRANDS = 20;           // lines that make up the trunk, each ending in a root
export const LIMBS = 40;             // main branches, two per strand

export const TRUNK = { baseY: 34, topY: 96, rBase: 32, rWaist: 27, rTop: 46, waistAt: 0.5, twist: Math.PI * 0.22 };
/* The crown is an ellipsoid around (0, mid, 0): R and Rz are its half-widths, up and down its reach above and below mid. */
export const CROWN = { R: 255, Rz: 150, mid: 100, up: 200, down: 45 };

export const GROW = {
  start: 1.2,          // the root tips light up
  roots: 1.6,          // the light runs in from the root tips to the trunk foot
  trunk: 1.0,          // and climbs the trunk
  crownDelay: 1.2,     // the crown starts filling this long after the light reaches the trunk top
  crownSpread: 3.0,    // and takes about this long
  lineDelay: 0.4,      // longest random wait before a strand lights
  sprigDelay: 0.25,    // longest random wait before a branch, fork or twig lights
};
export const SPEED = { limb: 95, fork: 85, twig: 70, tendril: 60 };   // how fast the light runs along each kind of line, m/s

export const TWINKLE_DURATION = 14;   // the finished tree twinkles this long
export const FADE_DURATION = 3.5;     // then every drone goes dark at a random moment within this window
export const PAUSE_DURATION = 3;      // and the sky stays dark before the show starts over
