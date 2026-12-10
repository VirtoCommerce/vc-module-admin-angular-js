using System;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Primitives;

namespace VirtoCommerce.AdminAngularJs.Web;

/// <summary>
/// The files of the admin, which are not there while the admin UI is turned off. The platform cannot hide them itself:
/// once they join its web root, nothing tells them from the platform's own files. Images stay: the platform's default
/// UI customization points every app at <c>/images/logo.png</c>, and other apps work while the admin UI is off.
/// </summary>
internal sealed class AdminUIFileProvider(IFileProvider fileProvider, Func<bool> isAdminUIEnabled) : IFileProvider
{
    private const string ImagesFolder = "images/";

    public IFileInfo GetFileInfo(string subpath)
    {
        return isAdminUIEnabled() || IsImage(subpath) ? fileProvider.GetFileInfo(subpath) : new NotFoundFileInfo(subpath);
    }

    public IDirectoryContents GetDirectoryContents(string subpath)
    {
        return isAdminUIEnabled() ? fileProvider.GetDirectoryContents(subpath) : NotFoundDirectoryContents.Singleton;
    }

    public IChangeToken Watch(string filter)
    {
        return fileProvider.Watch(filter);
    }

    private static bool IsImage(string subpath)
    {
        return subpath.TrimStart('/').StartsWith(ImagesFolder, StringComparison.OrdinalIgnoreCase);
    }
}
