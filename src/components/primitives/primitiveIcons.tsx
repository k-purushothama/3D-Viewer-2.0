import {
  Box as BoxIcon,
  Circle as CircleIcon,
  Cone as ConeIcon,
  Cylinder as CylinderIcon,
  Donut as DonutIcon,
  Pill as PillIcon,
  type LucideIcon,
} from 'lucide-react';
import type { PrimitiveKind } from '@/viewer';

export const PRIMITIVE_ICONS: Record<PrimitiveKind, LucideIcon> = {
  sphere: CircleIcon,
  box: BoxIcon,
  cylinder: CylinderIcon,
  cone: ConeIcon,
  torus: DonutIcon,
  capsule: PillIcon,
};
