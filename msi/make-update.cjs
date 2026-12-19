const fs=require('fs'),p=require('path'),crypto=require('crypto');
const root='check/mod/dist/win-unpacked',id=x=>'I'+crypto.createHash('sha256').update(x).digest('hex').slice(0,24);
const reg=x=>'<RegistryValue Root="HKCU" Key="Software\\MusicModLocal\\Files" Name="'+id(x)+'" Type="integer" Value="1" KeyPath="yes"/>';
function tree(d){
let s='';
for(let f of fs.readdirSync(d)){
let a=p.join(d,f),k=id(a);
if(fs.statSync(a).isDirectory())s+='<Directory Id="D'+k+'" Name="'+f+'">'+tree(a)+'</Directory>';
else s+='<Component Id="C'+k+'" Guid="*">'+reg(a)+'<File Id="F'+k+'" Source="'+a+'"/></Component>';
}
return s}
fs.writeFileSync('music.wxs','<Wix xmlns="http://wixtoolset.org/schemas/v4/wxs"><Package Name="Яндекс Музыка Mod 5.132 (автообновление)" Manufacturer="MusicMod Local" Version="5.132.0" Language="1049" Codepage="1251" UpgradeCode="02DF298A-25F9-4C8D-95B7-76241A440DF1" Scope="perUser"><MajorUpgrade AllowSameVersionUpgrades="yes" DowngradeErrorMessage="A newer version is installed."/><MediaTemplate EmbedCab="yes"/><StandardDirectory Id="LocalAppDataFolder"><Directory Id="INSTALLDIR" Name="MusicModLocal">'+tree(root)+'</Directory></StandardDirectory><StandardDirectory Id="ProgramMenuFolder"><Component Id="Shortcut" Guid="*">'+reg('shortcut')+'<Shortcut Id="MusicShortcut" Name="Яндекс Музыка Mod 5.132" Target="[INSTALLDIR]Яндекс Музыка.exe" WorkingDirectory="INSTALLDIR"/></Component></StandardDirectory><Feature Id="Main"><ComponentRef Id="Shortcut"/>'+fs.readdirSync(root,{recursive:true}).map(f=>p.join(root,f)).filter(a=>fs.statSync(a).isFile()).map(a=>'<ComponentRef Id="C'+id(a)+'"/>').join('')+'</Feature></Package></Wix>')
fs.writeFileSync("music.wxs",fs.readFileSync("music.wxs","utf8").replaceAll('Guid="*"',()=>'Guid="'+crypto.randomUUID()+'"'))
