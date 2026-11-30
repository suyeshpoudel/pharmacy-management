import { PageHeader } from '../ui/PageHeader';

export function FeaturePlaceholder({ title }: { title: string }) {
  return (
    <div>
      <PageHeader title={title} description="This section is being connected to the pharmacy API." />
      <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center text-sm text-slate-500">
        Loading workspace…
      </div>
    </div>
  );
}
