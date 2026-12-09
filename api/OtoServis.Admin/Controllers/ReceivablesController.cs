using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using OtoServis.Admin.Filters;
using OtoServis.Admin.Models;
using OtoServis.Admin.Services;

namespace OtoServis.Admin.Controllers;

[Authorize]
[RequireShop]
public class ReceivablesController(AdminDataService data) : Controller
{
    public override void OnActionExecuting(ActionExecutingContext context)
    {
        base.OnActionExecuting(context);
        if (User.GetShopRole() == "personel")
            context.Result = RedirectToAction("Index", "Dashboard");
    }

    public async Task<IActionResult> Index(
        string? tab,
        string? q,
        DateTime? from,
        DateTime? to,
        string? sort)
    {
        var model = await data.GetReceivablesAsync(tab, q, from, to, sort);
        return View(model);
    }

    [HttpGet]
    public async Task<IActionResult> Payments(Guid id)
    {
        var rows = await data.GetWorkOrderPaymentsAsync(id);
        return Json(rows.Select(p => new
        {
            p.Id,
            amount = p.Amount,
            method = p.Method,
            paidAt = p.PaidAt.ToLocalTime().ToString("dd.MM.yyyy HH:mm"),
            receivedByName = p.ReceivedByName,
        }));
    }

    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> RecordPayment(RecordWorkOrderPaymentViewModel model, string? returnTab, string? returnQ)
    {
        if (!ModelState.IsValid)
        {
            TempData["Error"] = "Geçersiz tahsilat bilgisi.";
            return RedirectToAction(nameof(Index), new { tab = returnTab, q = returnQ });
        }

        var (ok, error, _) = await data.AddWorkOrderPaymentAsync(model.WorkOrderId, model.Amount, model.Method);
        if (!ok)
            TempData["Error"] = error ?? "Tahsilat kaydedilemedi.";
        else
            TempData["Success"] = $"{model.Amount:N2} ₺ tahsilat kaydedildi.";

        return RedirectToAction(nameof(Index), new { tab = returnTab ?? "open", q = returnQ });
    }
}
