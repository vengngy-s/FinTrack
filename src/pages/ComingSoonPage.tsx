import { Construction } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { EmptyState, PageHeader } from '@/components/common'

export default function ComingSoonPage({ title }: { title: string }) {
  return (
    <>
      <PageHeader title={title} />
      <Card>
        <EmptyState icon={Construction} title="Coming in Part 2" description="This page is part of the next update. Your data is already being stored, so it will appear here automatically." />
      </Card>
    </>
  )
}
