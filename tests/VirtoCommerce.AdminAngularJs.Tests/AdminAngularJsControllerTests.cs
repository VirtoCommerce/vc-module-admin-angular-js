using System;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using VirtoCommerce.AdminAngularJs.Web.Controllers;
using VirtoCommerce.AdminAngularJs.Web.Models;
using VirtoCommerce.Platform.Core;
using VirtoCommerce.Platform.Core.Swagger;
using Xunit;

namespace VirtoCommerce.AdminAngularJs.Tests;

[Trait("Category", "Unit")]
public class AdminAngularJsControllerTests
{
    [Fact]
    public async Task Index_PlatformUIDisabled_ReturnsAdminUITurnedOffPage()
    {
        var controller = CreateController(new AdminUIContext(), enable: false);

        var result = await controller.Index();

        var content = Assert.IsType<ContentResult>(result);
        Assert.True(content.StatusCode is null or StatusCodes.Status200OK);
        Assert.StartsWith("text/html", content.ContentType);
        Assert.Contains("The admin UI is turned off on this instance.", content.Content);
    }

    [Fact]
    public async Task Index_PlatformUIDisabledSwaggerDisabled_OmitsApiDocumentationLink()
    {
        var controller = CreateController(new AdminUIContext(), enable: false, swaggerEnabled: false);

        var result = await controller.Index();

        var content = Assert.IsType<ContentResult>(result);
        Assert.DoesNotContain("/docs", content.Content);
        Assert.Contains("/health", content.Content);
    }

    [Fact]
    public async Task Index_PlatformUIDisabledSwaggerEnabled_ShowsApiDocumentationLink()
    {
        var httpContext = new DefaultHttpContext();
        httpContext.Request.PathBase = "/vc";
        var controller = CreateController(new AdminUIContext(), enable: false, swaggerEnabled: true, httpContext: httpContext);

        var result = await controller.Index();

        var content = Assert.IsType<ContentResult>(result);
        Assert.Contains("""<a href="/vc/docs">API documentation</a>""", content.Content);
    }

    [Fact]
    public async Task Index_PlatformUIDisabledPathBaseNeedsEncoding_HtmlEncodesLinks()
    {
        var httpContext = new DefaultHttpContext();
        httpContext.Request.PathBase = "/a&b";
        var controller = CreateController(new AdminUIContext(), enable: false, swaggerEnabled: true, httpContext: httpContext);

        var result = await controller.Index();

        var content = Assert.IsType<ContentResult>(result);
        Assert.Contains("/a&amp;b/health", content.Content);
        Assert.DoesNotContain("/a&b/", content.Content);
    }

    [Fact]
    public async Task Index_PlatformUIDisabledPathBaseWithAReservedCharacter_LinksKeepItEscaped()
    {
        var httpContext = new DefaultHttpContext();
        httpContext.Request.PathBase = "/a#b";
        var controller = CreateController(new AdminUIContext(), enable: false, swaggerEnabled: true, httpContext: httpContext);

        var result = await controller.Index();

        var content = Assert.IsType<ContentResult>(result);
        Assert.Contains("href=\"/a%23b/health\"", content.Content);
    }

    [Fact]
    public async Task Index_NoLicenseNoDemo_RendersDefaults()
    {
        var context = new AdminUIContext
        {
            PlatformVersion = "3.1079.0",
            AllowInstallModules = false,
            ForceWebSockets = true,
            EnvironmentBanner = new EnvironmentBannerOptions { Enable = true, Name = "QA", ThemePreset = "orange" },
        };
        var controller = CreateController(context);

        var model = GetModel(await controller.Index());

        Assert.Equal("3.1079.0", model.PlatformVersion.Value);
        Assert.Equal("''", model.DemoCredentials.Value);
        Assert.Equal("''", model.DemoResetTime.Value);
        Assert.Null(model.License);
        Assert.True(model.SendDiagnosticData);
        Assert.False(model.RefreshProbingFolder);
        Assert.True(model.ForceWebSockets);
        Assert.True(model.ShowEnvironmentBanner);
        Assert.Equal("QA", model.EnvironmentName.Value);
        Assert.Equal("orange", model.EnvironmentTheme.Value);
    }

    [Fact]
    public async Task Index_LicenseAndDemo_RendersJavaScriptLiteralsWithSingleQuotes()
    {
        var context = new AdminUIContext
        {
            DemoCredentials = "{ userName: 'admin', password: 'store' }",
            DemoResetTime = new DateTime(2026, 10, 14, 3, 0, 0, DateTimeKind.Utc),
            License = new { Type = "Commercial", CustomerName = "Acme", ExpirationDate = new DateTime(2027, 1, 1, 0, 0, 0, DateTimeKind.Utc) },
            SendDiagnosticData = false,
        };
        var controller = CreateController(context);

        var model = GetModel(await controller.Index());

        // The values go verbatim into the ng-init attribute, so they must not contain double quotes
        Assert.Equal("{ userName: 'admin', password: 'store' }", model.DemoCredentials.Value);
        Assert.Equal("'2026-10-14T03:00:00Z'", model.DemoResetTime.Value);
        Assert.Equal("{'type':'Commercial','customerName':'Acme','expirationDate':'2027-01-01T00:00:00Z'}", model.License.Value);
        Assert.False(model.SendDiagnosticData);
    }

    [Theory]
    [InlineData("", null, "/")]
    [InlineData("", "/apps/platform", "/apps/platform/")]
    [InlineData("/vc", "/apps/platform", "/vc/apps/platform/")]
    [InlineData("/vc", null, "/vc/")]
    public async Task Index_BaseHref_FollowsThePathBaseAndTheMountPath(string pathBase, string mountPath, string expected)
    {
        var httpContext = new DefaultHttpContext();
        httpContext.Request.PathBase = pathBase;
        if (mountPath != null)
        {
            httpContext.Features.Set(new AdminUIRequestFeature(Web.Module.AppId, mountPath));
        }
        var controller = CreateController(new AdminUIContext(), httpContext: httpContext);

        var model = GetModel(await controller.Index());

        Assert.Equal(expected, model.BaseHref);
    }

    [Fact]
    public async Task Index_PlatformUIOptionsChangeAtRuntime_FollowsTheCurrentValue()
    {
        var options = new FakeOptionsMonitor<PlatformUIOptions>(new PlatformUIOptions { Enable = false });
        var controller = CreateController(new AdminUIContext(), options);

        Assert.IsType<ContentResult>(await controller.Index());

        options.CurrentValue = new PlatformUIOptions { Enable = true };

        GetModel(await controller.Index());
    }

    private static AdminAngularJsController CreateController(AdminUIContext context, bool enable = true, bool swaggerEnabled = true, HttpContext httpContext = null)
    {
        return CreateController(context, new FakeOptionsMonitor<PlatformUIOptions>(new PlatformUIOptions { Enable = enable }), swaggerEnabled, httpContext);
    }

    private static AdminAngularJsController CreateController(AdminUIContext context, IOptionsMonitor<PlatformUIOptions> platformUIOptions, bool swaggerEnabled = true, HttpContext httpContext = null)
    {
        return new AdminAngularJsController(
            platformUIOptions,
            Options.Create(new SwaggerPlatformOptions { Enable = swaggerEnabled }),
            new FakeContextProvider(context))
        {
            ControllerContext = new ControllerContext { HttpContext = httpContext ?? new DefaultHttpContext() },
        };
    }

    private static AdminAngularJsIndexModel GetModel(ActionResult result)
    {
        var view = Assert.IsType<ViewResult>(result);
        return Assert.IsType<AdminAngularJsIndexModel>(view.Model);
    }

    private sealed class FakeOptionsMonitor<T>(T currentValue) : IOptionsMonitor<T>
    {
        public T CurrentValue { get; set; } = currentValue;

        public T Get(string name) => CurrentValue;

        public IDisposable OnChange(Action<T, string> listener) => null;
    }

    private sealed class FakeContextProvider(AdminUIContext context) : IAdminUIContextProvider
    {
        public Task<AdminUIContext> GetContextAsync(CancellationToken cancellationToken = default) => Task.FromResult(context);
    }
}
