import React from "react";
import { Composition } from "remotion";
import { Video, total } from "./Video";

export const Root: React.FC = () => (
  <Composition id="Aldgate" component={Video} durationInFrames={total} fps={30} width={1920} height={1080} />
);
