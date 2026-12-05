import ts from "typescript";
import fs from "node:fs/promises";
import path from "node:path";
const directory="packages/desktop-app/src",labels=JSON.parse(await fs.readFile(path.join(directory,"ui.en.json"),"utf8")),backup="实片验收/功能对齐验收/bilingual-before-20261203";
await fs.mkdir(backup,{recursive:true});
const factory=ts.factory,printer=ts.createPrinter({newLine:ts.NewLineKind.LineFeed,neverAsciiEscape:true});
const key=text=>text.replace(/\s+/g," ").trim(),translated=text=>/[\u3400-\u9fff]/.test(text)&&Object.hasOwn(labels,key(text));
const call=text=>factory.createCallExpression(factory.createIdentifier("uiText"),undefined,[factory.createStringLiteral(text)]);
function jsxText(text){const lines=text.split(/\r\n|\n|\r/);let last=0;for(let i=0;i<lines.length;i++)if(/[^ \t]/.test(lines[i]))last=i;let result="";for(let i=0;i<lines.length;i++){let line=lines[i].replace(/\t/g," ");if(i!==0)line=line.replace(/^ +/,"");if(i!==lines.length-1)line=line.replace(/ +$/,"");if(line){if(i!==last)line+=" ";result+=line;}}return result;}
let changedFiles=0,replacements=0;
for(const name of await fs.readdir(directory)){
 if(!name.endsWith(".tsx")||name==="studio-preferences.tsx")continue;
 const file=path.join(directory,name),original=await fs.readFile(file,"utf8"),source=ts.createSourceFile(name,original,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let changed=0;
 const transformed=ts.transform(source,[context=>{
  function value(node){if(ts.isStringLiteral(node)&&translated(node.text)){changed++;return call(node.text);}if(ts.isConditionalExpression(node))return factory.updateConditionalExpression(node,node.condition,node.questionToken,value(node.whenTrue),node.colonToken,value(node.whenFalse));if(ts.isBinaryExpression(node)&&[ts.SyntaxKind.PlusToken,ts.SyntaxKind.BarBarToken,ts.SyntaxKind.QuestionQuestionToken].includes(node.operatorToken.kind))return factory.updateBinaryExpression(node,value(node.left),node.operatorToken,value(node.right));return visit(node);}
  function visit(node){
   if(ts.isJsxText(node)){const text=jsxText(node.text);if(translated(text)){changed++;return factory.createJsxExpression(undefined,call(text));}return node;}
   if(ts.isJsxAttribute(node)){
    const attribute=node.name.getText(source);
    if(["aria-label","placeholder","title","alt","label"].includes(attribute)&&node.initializer){if(ts.isStringLiteral(node.initializer)&&translated(node.initializer.text)){changed++;return factory.updateJsxAttribute(node,node.name,factory.createJsxExpression(undefined,call(node.initializer.text)));}if(ts.isJsxExpression(node.initializer)&&node.initializer.expression)return factory.updateJsxAttribute(node,node.name,factory.updateJsxExpression(node.initializer,value(node.initializer.expression)));}
    // Event bodies, option values, names, IDs and data bindings keep their original values.
    return node;
   }
   if(ts.isJsxExpression(node)&&node.expression)return factory.updateJsxExpression(node,value(node.expression));
   if(ts.isJsxElement(node)&&node.openingElement.tagName.getText(source)==="option"&&!node.openingElement.attributes.properties.some(attribute=>ts.isJsxAttribute(attribute)&&attribute.name.getText(source)==="value")&&node.children.length===1&&ts.isJsxText(node.children[0])&&translated(jsxText(node.children[0].text))){const attributes=factory.updateJsxAttributes(node.openingElement.attributes,[...node.openingElement.attributes.properties,factory.createJsxAttribute(factory.createIdentifier("value"),factory.createStringLiteral(jsxText(node.children[0].text).trim()))]);node=factory.updateJsxElement(node,factory.updateJsxOpeningElement(node.openingElement,node.openingElement.tagName,node.openingElement.typeArguments,attributes),node.children,node.closingElement);}
   return ts.visitEachChild(node,visit,context);
  }
  return node=>ts.visitNode(node,visit);
 }]);
 if(changed){let result=transformed.transformed[0];if(!source.statements.some(node=>ts.isImportDeclaration(node)&&node.moduleSpecifier.text==="./ui-text")){result=factory.updateSourceFile(result,[factory.createImportDeclaration(undefined,factory.createImportClause(false,undefined,factory.createNamedImports([factory.createImportSpecifier(false,undefined,factory.createIdentifier("uiText"))])),factory.createStringLiteral("./ui-text"),undefined),...result.statements]);}try{await fs.copyFile(file,path.join(backup,name),1);}catch(error){if(error.code!=="EEXIST")throw error;}const output=printer.printFile(result),parsed=ts.createSourceFile(name,output,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);if(parsed.parseDiagnostics.length)throw new Error(name+": transformed JSX failed syntax validation");const expressions=node=>{let count=0;const scan=child=>{if(ts.isJsxExpression(child)&&child.expression)count++;ts.forEachChild(child,scan);};scan(node);return count;};if(expressions(parsed)<expressions(source))throw new Error(name+": original JSX expressions were removed");await fs.writeFile(file,output);changedFiles++;replacements+=changed;}
 transformed.dispose();
}
console.log(JSON.stringify({changedFiles,replacements,backup}));
