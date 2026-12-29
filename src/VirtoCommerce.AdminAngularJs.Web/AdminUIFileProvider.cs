using System;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Primitives;

namespace VirtoCommerce.AdminAngularJs.Web;

/// <summary>
/// The files of the admin, which are not there while the admin UI is turned off. The platform cannot hide them itself:
/// once they join its web root, nothing tells them from the platform's own files.
/// </summary>
internal sealed class AdminUIFileProvider(IFileProvider fileProvider, Func<bool> isAdminUIEnabled) : IFileProvider
{
    public IFileInfo GetFileInfo(string subpath)
    {
        return isAdminUIEnabled() ? fileProvider.GetFileInfo(subpath) : new NotFoundFileInfo(subpath);
    }

    public IDirectoryContents GetDirectoryContents(string subpath)
    {
        return isAdminUIEnabled() ? fileProvider.GetDirectoryContents(subpath) : NotFoundDirectoryContents.Singleton;
    }

    public IChangeToken Watch(string filter)
    {
        return fileProvider.Watch(filter);
    }
}
