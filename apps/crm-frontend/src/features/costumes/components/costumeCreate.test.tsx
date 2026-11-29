import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../../test/render";
import { API_URL, server } from "../../../../test/server";
import { CostumeCreateForm } from "./costumeCreate";

// В jsdom нет createImageBitmap/canvas: сжатие подменяем готовым результатом
vi.mock("../photos/utils/compressImage", () => ({
  compressImage: async () => ({
    image: new Blob(["img"], { type: "image/jpeg" }),
    thumb: new Blob(["th"], { type: "image/jpeg" }),
    width: 1600,
    height: 1200,
  }),
}));

const tree = [
  {
    id: 1,
    name: "Национальные",
    sortOrder: 1,
    children: [{ id: 11, name: "Кавказские", sortOrder: 1 }],
  },
];

const created = (body: object) => ({
  costumeId: 77,
  name: "Кавказский",
  inventoryCode: "C-0077",
  photoCount: 0,
  ...body,
});

describe("CostumeCreateForm", () => {
  let requests: Record<string, unknown>[];

  beforeEach(() => {
    requests = [];
    server.use(
      http.get(`${API_URL}/costume-categories`, () => HttpResponse.json(tree)),
      http.post(`${API_URL}/costumes`, async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        requests.push(body);
        return HttpResponse.json(created({ name: body.name }), { status: 201 });
      }),
    );
  });

  it("creates a costume from the name alone with Enter and the default parts", async () => {
    const onCreated = vi.fn();
    renderWithProviders(<CostumeCreateForm onCreated={onCreated} />);

    await userEvent.type(screen.getByLabelText("Название нового костюма"), "Кавказский{Enter}");

    await waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
    expect(requests[0]).toEqual({
      name: "Кавказский",
      categoryId: null,
      gender: null,
      heightFrom: null,
      heightTo: null,
      sizeLabel: null,
      parts: [{ name: "Головной убор", qty: 1 }],
    });
    expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({ costumeId: 77, inventoryCode: "C-0077" }));
  });

  it("sends category, gender, height, size and edited parts", async () => {
    renderWithProviders(<CostumeCreateForm onCreated={vi.fn()} />);

    await userEvent.type(screen.getByLabelText("Название нового костюма"), "Кавказский");
    await userEvent.click(screen.getByRole("combobox", { name: "Категория" }));
    await userEvent.click(await screen.findByText("Национальные › Кавказские"));
    await userEvent.click(screen.getByRole("button", { name: "Девочка" }));
    await userEvent.type(screen.getByLabelText("Рост от, см"), "104");
    await userEvent.type(screen.getByLabelText("до, см"), "116");
    await userEvent.type(screen.getByLabelText("Размер с бирки"), "Р32");
    // снять состав по умолчанию и добавить подсказку + свою часть
    await userEvent.click(screen.getByRole("button", { name: "Убрать: Головной убор" }));
    await userEvent.click(screen.getByRole("button", { name: "Фартук" }));
    await userEvent.type(screen.getByLabelText("Своя часть состава"), "Хвост{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Создать и выбрать" }));

    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]).toMatchObject({
      name: "Кавказский",
      categoryId: 11,
      gender: "girl",
      heightFrom: 104,
      heightTo: 116,
      sizeLabel: "Р32",
      parts: [
        { name: "Фартук", qty: 1 },
        { name: "Хвост", qty: 1 },
      ],
    });
  });

  it("does not create a costume when the height range is reversed", async () => {
    renderWithProviders(<CostumeCreateForm onCreated={vi.fn()} />);

    await userEvent.type(screen.getByLabelText("Название нового костюма"), "Кавказский");
    await userEvent.type(screen.getByLabelText("Рост от, см"), "120");
    await userEvent.type(screen.getByLabelText("до, см"), "104");
    await userEvent.click(screen.getByRole("button", { name: "Создать и выбрать" }));

    expect(await screen.findByText("«До» не может быть меньше «от»")).toBeInTheDocument();
    expect(requests).toHaveLength(0);
  });

  it("uploads photos taken before the costume existed right after it is created", async () => {
    const uploads: string[] = [];
    server.use(
      http.post(`${API_URL}/costumes/77/photos`, async ({ request }) => {
        uploads.push(await request.text());
        return HttpResponse.json(
          { id: 1, url: "http://img.test/a.jpg", thumbUrl: "http://img.test/t.jpg", width: 1600, height: 1200 },
          { status: 201 },
        );
      }),
    );
    const { container } = renderWithProviders(<CostumeCreateForm onCreated={vi.fn()} />);

    await userEvent.type(screen.getByLabelText("Название нового костюма"), "Кавказский");
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(fileInput, [new File(["a"], "a.jpg", { type: "image/jpeg" })]);
    await userEvent.click(await screen.findByRole("button", { name: /↑ 0\/1/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("↑ 0/1")).toBeInTheDocument();
    // пока костюма нет, кадр ждёт в памяти
    expect(uploads).toHaveLength(0);
    await userEvent.click(within(dialog).getByRole("button", { name: "Готово" }));

    await userEvent.click(screen.getByRole("button", { name: "Создать и выбрать" }));

    await waitFor(() => expect(uploads).toHaveLength(1));
    expect(uploads[0]).toContain('name="width"');
  });
});
