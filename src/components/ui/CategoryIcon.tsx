"use client";

import {
  Bitcoin,
  Circle,
  Clapperboard,
  Cpu,
  Globe,
  Landmark,
  Sparkles,
  TrendingUp,
  Trophy,
} from "lucide-react";
import type { Category } from "@/shared/types";

export function CategoryIcon({
  category,
  size = 20,
}: {
  category: Category | "ForYou";
  size?: number;
}) {
  const props = { size, strokeWidth: 1.5, "aria-hidden": true as const };
  switch (category) {
    case "Politics":
      return <Landmark {...props} />;
    case "Sports":
      return <Trophy {...props} />;
    case "Crypto":
      return <Bitcoin {...props} />;
    case "Economy":
      return <TrendingUp {...props} />;
    case "Tech":
      return <Cpu {...props} />;
    case "Culture":
      return <Clapperboard {...props} />;
    case "World":
      return <Globe {...props} />;
    case "ForYou":
      return <TrendingUp {...props} />;
    default:
      return <Circle {...props} />;
  }
}

// Keep unused icon tree-shaken; never render Sparkles in UI (§17.2)
void Sparkles;
