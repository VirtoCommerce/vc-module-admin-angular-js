using System.Net;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Html;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Newtonsoft.Json;
using Newtonsoft.Json.Serialization;
using VirtoCommerce.AdminAngularJs.Web.Models;
using VirtoCommerce.Platform.Core;
using VirtoCommerce.Platform.Core.Swagger;

namespace VirtoCommerce.AdminAngularJs.Web.Controllers;

/// <summary>
/// Serves the AngularJS admin page at "/". The platform routes "/" here when this admin UI owns the site root
/// (VirtoCommerce:PlatformUI:RootApp), and "/apps/platform/" in any case: requests under that path reach the platform as
/// if they came to the site root, and the page's base href keeps the browser on /apps/platform/ for its relative URLs.
/// GET and HEAD, as "/" is what load balancers probe.
/// </summary>
[ApiExplorerSettings(IgnoreApi = true)]
public class AdminAngularJsController(
    IOptionsMonitor<PlatformUIOptions> platformUIOptions,
    IOptions<SwaggerPlatformOptions> swaggerOptions,
    IAdminUIContextProvider contextProvider) : Controller
{
    private static readonly JsonSerializerSettings _jsonSettings = new()
    {
        ContractResolver = new CamelCasePropertyNamesContractResolver(),
        DateTimeZoneHandling = DateTimeZoneHandling.Utc,
    };

    [AcceptVerbs("GET", "HEAD", Route = "/")]
    [AdminUIPage(Module.AppId)]
    [AllowAnonymous]
    public async Task<ActionResult> Index()
    {
        if (!platformUIOptions.CurrentValue.Enable)
        {
            return Content(BuildAdminUITurnedOffPage(Request.PathBase.ToUriComponent(), swaggerOptions.Value.Enable), "text/html; charset=utf-8");
        }

        var context = await contextProvider.GetContextAsync(HttpContext.RequestAborted);

        var mountPath = HttpContext.Features.Get<AdminUIRequestFeature>()?.MountPath;

        var model = new AdminAngularJsIndexModel
        {
            BaseHref = $"{Request.PathBase}{mountPath}/",
            PlatformVersion = new HtmlString(context.PlatformVersion),
            DemoCredentials = new HtmlString(string.IsNullOrEmpty(context.DemoCredentials) ? "''" : context.DemoCredentials),
            DemoResetTime = new HtmlString(context.DemoResetTime.HasValue ? ToJavaScript(context.DemoResetTime.Value) : "''"),
            License = context.License == null ? null : new HtmlString(ToJavaScript(context.License)),
            SendDiagnosticData = context.SendDiagnosticData,
            RefreshProbingFolder = context.AllowInstallModules,
            ForceWebSockets = context.ForceWebSockets,
            ShowEnvironmentBanner = context.EnvironmentBanner?.Enable ?? false,
            EnvironmentName = new HtmlString(context.EnvironmentBanner?.Name),
            EnvironmentTheme = new HtmlString(context.EnvironmentBanner?.ThemePreset),
        };

        return View(model);
    }

    // The values go into an ng-init attribute delimited by double quotes, so the JSON uses single ones
    private static string ToJavaScript(object value)
    {
        return JsonConvert.SerializeObject(value, _jsonSettings).Replace("\"", "'");
    }

    // Reached at /apps/platform/ only: while the admin UI is off no admin UI owns "/", so the platform answers it with its
    // own page. The text follows the platform's landing page; this method can go once the module requires a platform
    // that answers the root of an admin UI mount itself while the admin UI is off.
    private static string BuildAdminUITurnedOffPage(string pathBase, bool swaggerEnabled)
    {
        var encodedPathBase = WebUtility.HtmlEncode(pathBase);
        var apiDocumentationItem = swaggerEnabled
            ? $"""<li><a href="{encodedPathBase}/docs">API documentation</a></li>"""
            : string.Empty;

        return $$"""
            <!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="utf-8" />
                <meta name="viewport" content="width=device-width, initial-scale=1.0" />
                <title>Virto Commerce Platform</title>
                <style>
                    body { font-family: system-ui, sans-serif; margin: 2rem; color: #262626; }
                </style>
            </head>
            <body>
                <h1>Virto Commerce Platform</h1>
                <p>The platform is running. The admin UI is turned off on this instance.</p>
                <ul>
                    {{apiDocumentationItem}}
                    <li><a href="{{encodedPathBase}}/health">Health</a></li>
                </ul>
            </body>
            </html>
            """;
    }
}
