import { useLocation } from "wouter";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { activeItemId, type NavItem } from "@/lib/navigation";
import { NavRow } from "./NavRow";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  items: NavItem[];
};

/**
 * Small bottom sheet for a tab that stands for more than one destination
 * (Report -> Care Signal or Code Signal). Always shows every choice with its
 * one-line description, so nobody has to know where a destination is hidden.
 */
export function TabChooserSheet({ open, onOpenChange, title, description, items }: Props) {
  const [location] = useLocation();
  const currentId = activeItemId(items, location);
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <DrawerHeader className="px-4 pb-1 pt-3 text-left group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left">
          <DrawerTitle className="text-base">{title}</DrawerTitle>
          <DrawerDescription>{description}</DrawerDescription>
        </DrawerHeader>
        <div className="flex flex-col gap-1 px-2 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-1">
          {items.map((item) => (
            <NavRow
              key={item.id}
              item={item}
              active={item.id === currentId}
              onNavigate={() => onOpenChange(false)}
            />
          ))}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
