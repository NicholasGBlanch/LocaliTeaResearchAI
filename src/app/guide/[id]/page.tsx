import { GuideContent } from "@/components/guide-content";
export const metadata = { title: "Your travel guide" };
export default async function GuidePage({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return <GuideContent id={id} />; }
