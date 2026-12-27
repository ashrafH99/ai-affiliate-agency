import React from "react";
import { Composition, registerRoot } from "remotion";
import { Film } from "./Film.jsx";
registerRoot(() => <Composition id="film" component={Film} width={1080} height={1920} fps={30} durationInFrames={30} defaultProps={{ film: { seconds: 1, shots: [] } }} calculateMetadata={({ props }) => ({ durationInFrames: Math.max(1, Math.round(props.film.seconds * 30)) })} />);
