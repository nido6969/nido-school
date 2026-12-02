import { createFileRoute, notFound } from "@tanstack/react-router";
import { HandbookViewer } from "@/components/site/HandbookViewer";

const HANDBOOKS: Record<string, string> = {
  primary: "NIDO Primary Handbook",
  toddler: "NIDO Toddler Handbook",
};

export const Route = createFileRoute("/handbook/$slug")({
  beforeLoad: ({ params }) => {
    if (!HANDBOOKS[params.slug]) throw notFound();
  },
  head: ({ params }) => ({
    meta: [
      { title: `${HANDBOOKS[params.slug] ?? "Handbook"} — NIDO Montessori Preschool` },
      { name: "robots", content: "noindex, nofollow, noarchive" },
    ],
  }),
  component: HandbookPage,
});

function HandbookPage() {
  const { slug } = Route.useParams();
  return <HandbookViewer slug={slug} title={HANDBOOKS[slug]} />;
}
