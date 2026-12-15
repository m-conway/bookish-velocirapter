# Visual Attitudes

This figure describes orientation at a fixed point. The Earth frame is a local tangent frame with north $N=-Z$, east $E=X$ and vertical $U=Y$. The aircraft frame has right $+X$, up $+Y$ and nose $-Z$. The model omits translation, accelerations, terrain relief, curvature and refraction.

## Rotation and angle construction

The three controls specify clockwise heading $\psi$, nose-up pitch $\theta$ and right-wing-down bank $\phi$. Degrees are converted to radians at the trigonometric boundary. Using active rotations on column vectors,

$$
R=R_y(-\psi)R_x(\theta)R_z(-\phi), \qquad
q=q_y(-\psi)q_x(\theta)q_z(-\phi).
$$

Three.js uses the intrinsic order `YXZ`. Apply the quaternion to $N,E,U$ to obtain the forward, right and up axes $n,r,u$. The columns of $R$ are $r,u,-n$. The view rotation is $R^\mathsf{T}$, equivalently the conjugate of the unit quaternion.

For the projection $p=n-(n\cdot U)U$, let $h=p/\|p\|$, $r_0=h\times U$ and $u_0=r_0\times n$. Here $r_0$ is the wings-level right axis and $u_0$ is up after pitch but before bank. The three directed arcs have the form $a\cos t+b\sin t$.

| Angle | Start $a$ | Tangent $b$ | Signed sweep |
| --- | --- | --- | --- |
| Heading | $N$ | $E$ | $\operatorname{atan2}(h\cdot E,h\cdot N)$ modulo $2\pi$ |
| Pitch | $h$ | $U$ | $\operatorname{atan2}(n\cdot U,\|p\|)$ |
| Bank | $r_0$ | $-u_0$ | $\operatorname{atan2}(-r\cdot u_0,r\cdot r_0)$ |

The control disambiguates the sign of an exact half-roll. At either pole $p=0$. There is no preferred heading meridian or wings-level reference. Only $\psi-\phi$ at nose-up and $\psi+\phi$ at nose-down remain observable in addition to the pitch. The pose remains valid. The HUD marks the pole and the diagram omits all three arcs.

## Projection

For a viewport of height $H$, focal length $f=H/(2\tan(65^\circ/2))$. The original 65° vertical field is retained to show the coaming and enough peripheral ground to compare it with the horizon at 15° of pitch. At an aspect ratio of 1.57 it spans about 90° horizontally. Narrowing the viewport crops the sides without stretching the cockpit. This is an illustrative lens choice.

Take $(x,y)$ in CSS pixels from the optical centre, positive down the screen. The Earth ray is proportional to $d=fn+xr-yu$. The horizon is $U\cdot d=0$, hence

$$
f\sin\theta-\cos\theta(x\sin\phi+y\cos\phi)=0.
$$

The shader uses the ray directly, avoiding division by $\cos\phi$ at knife-edge bank. For downward rays it intersects the plane 850 m below the eye. Grid spacing is 800 m. Both distances are illustrative.

For a pitch mark at elevation $\alpha$ and azimuth offset $\beta$, form $v=(h\cos\beta+r_0\sin\beta)\cos\alpha+U\sin\alpha$. The pixel coordinates are $f(v\cdot r,-v\cdot u)/(v\cdot n)$ for positive depth. Only the centre of the mark has the familiar de-rolled displacement $f\tan(\theta-\alpha)$. The heading tape and moving bank scale are indexed instruments.

The external camera is orthographic. Its two screen basis vectors project the 3D circle bases directly into ellipses. A face-on view preserves angles. In an oblique view the apparent angle generally differs from the spatial rotation. Labels report spatial rotations and stay upright. The Earth sphere is drawn behind the opaque skins, with dashes on the far side. Separate canvases cache the panel and sphere while the aircraft moves.

## Aircraft references

The [2019 Pilatus fact sheet, p. 2](https://www.pilatus-aircraft.com/assets/files/Brochures/PC-21/Pilatus-Aircraft-Ltd-PC-21-Factsheet.pdf#page=2) gives 11.23 m overall length, 9.11 m span, 4.00 m tail span, 1.00 m fuselage width, 2.39 m propeller diameter and 15.22 m² wing area. The [earlier Pilatus brochure, pp. 13, 38 and 40–41](https://www.pilatus-aircraft.com/assets/files/Brochures/PC-21/Pilatus-Aircraft-Ltd-PC-21-Brochure.pdf#page=38) gives 11.22 m length. This model uses the later figure. The [RAAF overview](https://www.airforce.gov.au/aircraft/pilatus-pc-21) rounds length and span to one decimal place.

The [RAAF plan view](https://www.airforce.gov.au/sites/default/files/styles/landscape_large/public/2023-02/PC-21.jpg?itok=-hlxKFV2) and [forward quarter view](https://www.airforce.gov.au/sites/default/files/styles/event_listings/public/2026-07/Air%20Force%20Roulettes%20-%201%20PC-21.jpg?itok=adY8kOMa) inform the silhouette. The model uses estimated stations, profiles, incidence, dihedral, hinges and a drawing pivot 4.58 m aft of the spinner tip. The pivot is not a measured centre of gravity. The eye point and panel proportions are photographic estimates. HUD symbology is for teaching.

## Verification

Run `node --test` for the maths and geometry suites. With Playwright and its Chromium browser available, start Astro with `pnpm exec astro dev --background` and run `node tests/attitude.browser.mjs`. An external Playwright installation can be supplied via `NODE_PATH`. The suite uses the local article by default and accepts an alternative full page URL in `ATTITUDE_URL`. It checks the actual rasterised horizon, interaction, resizing, independent instances and WebGL lifecycle.
