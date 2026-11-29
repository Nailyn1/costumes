import { Center, Image } from "@mantine/core";
import { IconShirt } from "@tabler/icons-react";

interface CostumeCoverProps {
  url?: string | null;
  size?: number;
}

/** Превью-обложка костюма; без фото — нейтральный значок. Грузится лениво. */
export function CostumeCover({ url, size = 48 }: CostumeCoverProps) {
  if (url) {
    return <Image src={url} alt="" loading="lazy" w={size} h={size} radius="sm" fit="cover" flex="0 0 auto" />;
  }
  return (
    <Center w={size} h={size} bg="gray.1" bdrs="sm" c="gray.5" style={{ flex: "0 0 auto" }}>
      <IconShirt size={size * 0.5} />
    </Center>
  );
}
