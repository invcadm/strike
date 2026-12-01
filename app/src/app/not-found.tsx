import Link from "next/link";
import { Empty } from "@/components/ui";

export default function NotFound() {
  return (
    <Empty title="Not found">
      <Link href="/" className="underline underline-offset-4 hover:text-amber">
        Back home
      </Link>
    </Empty>
  );
}
