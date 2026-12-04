export const mapConcurrent = async <Input, Output>(
  items: readonly Input[],
  limit: number,
  mapper: (item: Input, index: number) => Promise<Output>
): Promise<Output[]> => {
  const results: Output[] = Array.from({ length: items.length });
  let next = 0;
  const worker = async (): Promise<void> => {
    const index = next;
    next += 1;
    if (index >= items.length) {
      return;
    }
    results[index] = await mapper(items[index] as Input, index);
    await worker();
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker)
  );
  return results;
};
