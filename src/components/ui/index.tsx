// Local shadcn/ui components adapted to Tawfiq's typography and logical layout.
// Sheet and Dialog share the same focus, scroll lock and portal primitives.
import type { ComponentProps } from "react";
import * as Modal from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import * as Sections from "@radix-ui/react-accordion";
import { ChevronDown } from "lucide-react";

export const Dialog = Modal.Root,
  DialogTrigger = Modal.Trigger,
  DialogTitle = Modal.Title,
  DialogClose = Modal.Close;
export const Sheet = Modal.Root,
  SheetTrigger = Modal.Trigger,
  SheetTitle = Modal.Title,
  SheetClose = Modal.Close;
export function DialogContent({ className = "", ...props }: ComponentProps<typeof Modal.Content>) {
  return (
    <Modal.Portal>
      <Modal.Overlay data-slot="dialog-overlay" className="scrim" />
      <Modal.Content
        data-slot="dialog-content"
        aria-describedby={undefined}
        className={"dialog-panel " + className}
        {...props}
      />
    </Modal.Portal>
  );
}
export function SheetContent(props: ComponentProps<typeof Modal.Content>) {
  return <DialogContent data-slot="sheet-content" className="sheet" {...props} />;
}
export const DropdownMenu = Menu.Root,
  DropdownMenuTrigger = Menu.Trigger,
  DropdownMenuItem = Menu.Item;
export function DropdownMenuContent(props: ComponentProps<typeof Menu.Content>) {
  return (
    <Menu.Portal>
      <Menu.Content
        className="more-links"
        data-slot="dropdown-menu-content"
        align="end"
        sideOffset={4}
        collisionPadding={12}
        {...props}
      />
    </Menu.Portal>
  );
}
export const Accordion = Sections.Root,
  AccordionItem = Sections.Item,
  AccordionContent = Sections.Content;
export function AccordionTrigger({ children, ...props }: ComponentProps<typeof Sections.Trigger>) {
  return (
    <Sections.Header asChild>
      <h2>
        <Sections.Trigger
          data-slot="accordion-trigger"
          className="flex w-full items-center justify-between"
          {...props}
        >
          {children}
          <ChevronDown size={18} aria-hidden />
        </Sections.Trigger>
      </h2>
    </Sections.Header>
  );
}
export function Button({ className = "", ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      data-slot="button"
      className={"inline-flex items-center justify-center gap-2 " + className}
      {...props}
    />
  );
}
export function Skeleton({ className = "", ...props }: ComponentProps<"div">) {
  return <div data-slot="skeleton" className={"skeleton " + className} {...props} />;
}
