package android.content;

import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.InputStream;

/** Every file has a plain path here, so this only opens those. */
public class ContentResolver {
    public InputStream openInputStream(android.net.Uri u) throws FileNotFoundException { return new FileInputStream(u.getPath()); }
}
