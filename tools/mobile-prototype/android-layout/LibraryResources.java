import com.android.ide.common.rendering.api.ResourceNamespace;
import com.android.ide.common.rendering.api.ResourceReference;
import com.android.ide.common.resources.ResourceRepositoryUtil;
import com.android.ide.common.resources.ResourceValueMap;
import com.android.ide.common.resources.configuration.FolderConfiguration;
import com.android.layoutlib.bridge.Bridge;
import com.android.resources.ResourceType;
import com.android.resources.aar.AarSourceResourceRepository;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.*;

/**
 * The resources of the libraries on the class path, and of the app when PROBE_APP_RES names its
 * res folder: Android Studio's own repository reads each folder, as it does for a layout preview.
 * They share one table, as an app's merged resources do, under the ids of the generated R classes.
 */
final class LibraryResources {
  private static final Map<Integer,ResourceReference> references=new HashMap<>();
  private static final Map<ResourceReference,Integer> ids=new HashMap<>();
  private static final List<String> roots=new ArrayList<>();
  private static int next=0x7fff0000;

  private static List<String> lines(String name){
    try(var input=LibraryResources.class.getResourceAsStream(name)){
      if(input==null)return List.of();
      return new String(input.readAllBytes(),StandardCharsets.UTF_8).lines().toList();
    }catch(IOException e){throw new UncheckedIOException(e);}
  }

  private static void bind(int id,ResourceReference reference){
    var old=references.put(id,reference);
    if(old!=null)ids.remove(old);
    ids.put(reference,id);
  }

  /** The libraries' resources for this device, or an empty table when the host has none. */
  static Map<ResourceType,ResourceValueMap> load(FolderConfiguration device){
    Map<ResourceType,ResourceValueMap> all=new EnumMap<>(ResourceType.class);
    Map<String,Integer> fields=new HashMap<>();
    for(String line:lines("/aar-ids.tsv")){
      String[] field=line.split("\t");
      var type=ResourceType.fromClassName(field[1]);
      if(type==null)continue;
      int id=Integer.decode(field[0]);
      fields.put(type.getName()+"/"+field[2],id);
      bind(id,new ResourceReference(ResourceNamespace.RES_AUTO,type,field[2]));
    }
    var folders=new ArrayList<>(lines("/aar-res.txt"));
    String app=System.getenv("PROBE_APP_RES");
    if(app!=null && !folders.isEmpty())folders.add(app);
    for(String folder:folders){
      roots.add(folder);
      var repository=AarSourceResourceRepository.create(Path.of(folder),Path.of(folder).getParent().getFileName().toString());
      var configured=ResourceRepositoryUtil.getConfiguredResources(repository,device).row(ResourceNamespace.RES_AUTO);
      for(var entry:configured.entrySet()){
        var values=all.computeIfAbsent(entry.getKey(),type->ResourceValueMap.create());
        for(var value:entry.getValue().values()){
          values.put(value);
          // An R field spells a resource name with underscores; the resource keeps its dots.
          Integer id=fields.get(entry.getKey().getName()+"/"+value.getName().replaceAll("[.:-]","_"));
          if(id!=null)bind(id,value.asReference());
        }
      }
    }
    if(!folders.isEmpty())System.err.println("source LibraryResources "+folders.size()+" folders "+references.size()+" ids");
    return all;
  }

  static ResourceReference reference(int id){return references.get(id);}

  /** The id of a library or app resource; one outside the R classes is given the next free id. */
  static int id(ResourceReference reference){
    if(!ResourceNamespace.RES_AUTO.equals(reference.getNamespace()))
      return Bridge.getResourceId(reference.getResourceType(),reference.getName());
    Integer id=ids.get(reference);
    if(id==null){id=next++;bind(id,reference);}
    return id;
  }

  /** Whether a path is a file of one of the res folders. */
  static boolean owns(String path){
    for(String root:roots)if(path.startsWith(root+"/"))return true;
    return false;
  }
}
