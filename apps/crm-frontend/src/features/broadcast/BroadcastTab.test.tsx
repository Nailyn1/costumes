import { beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { BroadcastPreviewResponseSchema } from "@costumes/shared";
import { renderWithProviders } from "../../../test/render";
import { API_URL, server } from "../../../test/server";
import { BroadcastTab } from "./BroadcastTab";
import { useBroadcastDrafts } from "./broadcastDraft";

const rows = [1, 2].map((id) => ({
  visitId: id,
  visitCode: `910${id}`,
  issueTimeFrom: "10:00",
  issueTimeTo: "19:00",
  client: { id, name: id === 1 ? "Алия" : "Мария", phone: "+77071234567" },
  children: ["Маша"],
  costumes: [{ costumeId: id, inventoryCode: "C-0128", name: "Эльза" }],
  hasPreviousDelivery: true,
  noWhatsapp: false,
  alreadySent: false,
  hasHeldCostume: false,
  selectable: true,
  defaultSelected: true,
}));
beforeEach(() => {
  useBroadcastDrafts.setState({ drafts: {} });
  server.use(
    http.get(`${API_URL}/broadcasts/early-pickup/candidates`, () =>
      HttpResponse.json({ date: "2026-12-20", items: rows }),
    ),
    http.get(`${API_URL}/broadcasts/active`, () => HttpResponse.json(null)),
  );
});
describe("BroadcastTab", () => {
  it("keeps confirmation compact for many recipients and preserves individual preview", async () => {
    const user = userEvent.setup();
    const recipients = Array.from({ length: 60 }, (_, index) => ({
      clientId: index + 1,
      clientName: "Получатель",
      visitIds: [index + 1],
      visitCodes: [String(1000 + index)],
      variantIndex: index % 4,
      message: `Индивидуальный текст ${index + 1}`,
    }));
    server.use(
      http.post(`${API_URL}/broadcasts/early-pickup/preview`, () =>
        HttpResponse.json(
          BroadcastPreviewResponseSchema.parse({
            date: "2026-12-20",
            messageCount: 60,
            visitCount: 60,
            recipients,
            estimate: {
              remainingMessages: 60,
              minSeconds: 1180,
              maxSeconds: 1770,
              expectedSeconds: 1475,
              includesSendTime: false,
            },
          }),
        ),
      ),
    );
    renderWithProviders(<BroadcastTab date="2026-12-20" />);
    const first = await screen.findByRole("checkbox", {
      name: "Выбрать визит 9101",
    });
    await waitFor(() => expect(first).toBeChecked());
    await user.type(screen.getByLabelText(/Сегодня работаем до/), "19:30");
    await user.click(
      screen.getByRole("button", { name: "Отправить приглашения" }),
    );
    const confirmation = await screen.findByRole("dialog", {
      name: "Подтверждение рассылки",
    });
    expect(
      within(confirmation).getByText("Получателей: 60"),
    ).toBeInTheDocument();
    expect(
      within(confirmation).queryByText(/Индивидуальный текст/),
    ).not.toBeInTheDocument();
    expect(
      within(confirmation).getByRole("button", { name: "Запустить рассылку" }),
    ).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await user.click(screen.getAllByRole("button", { name: "Текст" })[0]);
    const individual = await screen.findByRole("dialog", {
      name: "Превью сообщения",
    });
    expect(
      within(individual).getByText("Индивидуальный текст 1"),
    ).toBeInTheDocument();
    expect(
      within(individual).queryByRole("button", { name: "Запустить рассылку" }),
    ).not.toBeInTheDocument();
  });
  it("asks for one issue date before loading candidates", () => {
    renderWithProviders(<BroadcastTab date={null} />);
    expect(
      screen.getByText("Для рассылки выберите один день выдачи."),
    ).toBeInTheDocument();
  });
  it("preserves selection during search and when the tab is remounted", async () => {
    const user = userEvent.setup();
    const view = renderWithProviders(<BroadcastTab date="2026-12-20" />);
    const first = await screen.findByRole("checkbox", {
      name: "Выбрать визит 9101",
    });
    await waitFor(() => expect(first).toBeChecked());
    await user.click(first);
    await user.type(screen.getByLabelText("Поиск по получателям"), "Мария");
    expect(
      screen.queryByRole("checkbox", { name: "Выбрать визит 9101" }),
    ).not.toBeInTheDocument();
    await user.clear(screen.getByLabelText("Поиск по получателям"));
    expect(
      screen.getByRole("checkbox", { name: "Выбрать визит 9101" }),
    ).not.toBeChecked();
    view.unmount();
    renderWithProviders(<BroadcastTab date="2026-12-20" />);
    expect(
      await screen.findByRole("checkbox", { name: "Выбрать визит 9101" }),
    ).not.toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "Выбрать визит 9102" }),
    ).toBeChecked();
  });
  it("applies deselect-all only to visible rows", async () => {
    const user = userEvent.setup();
    renderWithProviders(<BroadcastTab date="2026-12-20" />);
    await screen.findByRole("checkbox", { name: "Выбрать визит 9101" });
    await user.type(screen.getByLabelText("Поиск по получателям"), "Мария");
    await user.click(screen.getByRole("button", { name: "Снять все" }));
    await user.clear(screen.getByLabelText("Поиск по получателям"));
    expect(
      screen.getByRole("checkbox", { name: "Выбрать визит 9101" }),
    ).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "Выбрать визит 9102" }),
    ).not.toBeChecked();
  });
});
